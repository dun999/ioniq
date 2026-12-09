"use client";

import { useRouter } from "next/navigation";
import { ArrowsClockwise, Copy, Globe, Key, PiggyBank, Receipt, ShieldCheck, SignOut } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { useIoniq, useProfile } from "@/components/ioniq-provider";
import { ListRow } from "@/components/list-row";
import { useToast } from "@/components/toast";
import { addressUrl, networkLabel } from "@/lib/config";
import { shortAddress, shortUsd } from "@/lib/format";
import { useSchedules } from "@/lib/recurring";
import { useAssistantSession } from "@/lib/session";

const RULE = { ["--rule-inset" as string]: "62px" };

export default function Me() {
  const profile = useProfile();
  const { signOut } = useIoniq();
  const toast = useToast();
  const router = useRouter();
  const explorer = addressUrl(profile.account);
  const session = useAssistantSession();
  const schedules = useSchedules(profile.account);
  const limit = session.data?.status?.active ? `Up to ${shortUsd(session.data.status.perTxCap)}` : "Off";
  const active = schedules.data?.filter((s) => s.runsLeft > 0).length;

  const copy = (text: string, done: string) => {
    void navigator.clipboard.writeText(text);
    toast(done, "good");
  };

  return (
    <main>
      <section className="flex flex-col items-center pt-8 pb-8 text-center">
        <Avatar name={profile.name} seed={profile.account} size={88} />
        <h1 className="display mt-5 text-[28px]">@{profile.name}</h1>
        <button type="button" onClick={() => copy(`@${profile.name}`, "Username copied")} className="btn btn-secondary mt-4 h-9 gap-1.5 px-4 text-[15px] font-medium">
          <Copy size={16} /> Copy username
        </button>
      </section>

      <h2 className="mb-2 px-4 text-[15px] font-semibold text-fg-2">Money</h2>
      <div className="card rows overflow-hidden" style={RULE}>
        <ListRow icon={ShieldCheck} label="Assistant limits" value={session.isPending ? "" : limit} href="/limits" />
        <ListRow icon={ArrowsClockwise} label="Recurring payments" value={active === undefined ? "" : active ? `${active} active` : "None"} href="/recurring" />
        <ListRow icon={Receipt} label="Invoices" href="/invoices" />
        <ListRow icon={PiggyBank} label="Splits and pots" href="/groups" />
      </div>

      <h2 className="mt-7 mb-2 px-4 text-[15px] font-semibold text-fg-2">Security</h2>
      <div className="card rows overflow-hidden" style={RULE}>
        <ListRow icon={Key} label="Passkey" value="This phone" onClick={() => toast("Only your face or fingerprint on this phone can approve payments.")} />
        <ListRow icon={Copy} label="ioniq ID" value={<span>{shortAddress(profile.account)}</span>} onClick={() => copy(profile.account, "ioniq ID copied")} />
        <ListRow icon={Globe} label="Network" value={networkLabel} href={explorer} />
      </div>

      <div className="card rows mt-7 overflow-hidden" style={RULE}>
        <ListRow
          icon={SignOut}
          label="Sign out of this phone"
          tone="danger"
          onClick={() => {
            signOut();
            router.replace("/");
          }}
        />
      </div>
      <p className="mt-2 px-4 text-[13px] text-fg-3">Your money stays in your account. Sign back in any time with your passkey.</p>
    </main>
  );
}
