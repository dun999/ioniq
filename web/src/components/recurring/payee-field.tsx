"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { At, Check } from "@phosphor-icons/react";
import type { Address } from "viem";
import { Avatar } from "@/components/avatar";
import { cleanUsername, isValidUsername } from "@/lib/format";
import { resolveName } from "@/lib/ioniq";

export type Recipient = { name: string; address: Address };

export function PayeeField({ self, value, onChange }: {
  self: Address; value: Recipient | null; onChange: (value: Recipient | null) => void;
}) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const valid = isValidUsername(input);
  const result = useQuery({ queryKey: ["resolveName", search], queryFn: () => resolveName(search), enabled: valid && input === search });
  const match = input === search ? result.data : undefined;
  const isSelf = match?.toLowerCase() === self.toLowerCase();

  if (value) return (
    <button type="button" aria-label={`Change payee @${value.name}`} onClick={() => onChange(null)} className="card flex w-full items-center gap-3 px-4 py-2.5 text-left">
      <Avatar name={value.name} seed={value.address} size={40} />
      <span className="flex-1 truncate text-[17px] font-medium">@{value.name}</span>
      <span className="text-[15px] text-fg-2">Change</span>
    </button>
  );
  return (
    <>
      <label className="relative block">
        <At size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-3" />
        <input className="field pl-12" aria-label="Payee username" placeholder="Username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={input} onChange={e => setInput(cleanUsername(e.target.value))}
          onKeyDown={e => { if (e.key === "Enter" && match && !isSelf) onChange({ name: input, address: match }); }} />
      </label>
      {valid && (
        <div className="mt-2 text-[15px] text-fg-2" aria-live="polite">
          {match && !isSelf ? (
            <button type="button" onClick={() => onChange({ name: input, address: match })} className="card flex w-full items-center gap-3 px-4 py-2 text-left text-fg">
              <Avatar name={input} seed={match} size={36} /><span className="flex-1">@{input}</span><Check size={18} />
            </button>
          ) : isSelf ? "Choose someone other than yourself." : match === null ? `No one is called @${input} yet.`
            : result.isError && search === input ? <button type="button" onClick={() => void result.refetch()}>Couldn’t look up that name. Try again</button>
            : `Looking for @${input}…`}
        </div>
      )}
    </>
  );
}
