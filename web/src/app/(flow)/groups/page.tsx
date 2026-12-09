"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CaretRight, PiggyBank, UsersThree } from "@phosphor-icons/react";
import { GroupLoading, useGroupData } from "@/components/groups/shared";
import { useProfile } from "@/components/ioniq-provider";
import { Money } from "@/components/money";
import { LargeTitle, TopBar } from "@/components/top-bar";
import type { GroupItem } from "@/lib/groups";

export default function GroupsPage() {
  const profile = useProfile();
  const router = useRouter();
  const query = useGroupData<{ items: GroupItem[] }>({ account: profile.account });
  return <>
    <TopBar close onBack={() => router.push("/me")} />
    <LargeTitle>Groups and pots</LargeTitle>
    <nav className="grid grid-cols-2 gap-2.5">
      <Link href="/split/new" className="btn btn-secondary px-2"><UsersThree size={20} />Split a bill</Link>
      <Link href="/pot/new" className="btn btn-secondary px-2"><PiggyBank size={20} />Start a pot</Link>
    </nav>
    {!query.data ? <GroupLoading error={query.error} retry={query.refetch} /> : (["split", "pot"] as const).map(kind => {
      const rows = query.data.items.filter(i => i.kind === kind);
      return <section key={kind} className="mt-7">
        <h2 className="display mb-3 text-[22px]">{kind === "split" ? "Your splits" : "Your pots"}</h2>
        <div className="card rows overflow-hidden">{rows.length ? rows.map(i => <Link key={i.id} href={`/${kind}/${i.id}`} className="flex items-center gap-2.5 px-4 py-4 active:bg-white/[0.03]">
          <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-medium">{i.memo || (kind === "split" ? "Split a bill" : "Group pot")}</span><span className="block text-[13px] text-fg-2">{i.status}</span></span>
          <Money units={BigInt(kind === "pot" ? i.paid : i.total)} /><CaretRight size={15} className="text-fg-3" /></Link>) :
          <p className="px-4 py-5 text-[15px] text-fg-2">{kind === "split" ? "Bills you split with others appear here." : "Pots you start or chip in to appear here."}</p>}</div>
      </section>;
    })}
  </>;
}
