"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { ArrowCounterClockwise, ArrowUp, CaretRight, ShieldCheck } from "@phosphor-icons/react";
import { ActionCard, type CardState } from "@/components/assistant/action-card";
import { useActivity, useIoniq, useProfile } from "@/components/ioniq-provider";
import { IonMark } from "@/components/logo";
import { useToast } from "@/components/toast";
import { LargeTitle } from "@/components/top-bar";
import { planCard, runPlan } from "@/lib/agent-actions";
import { cardToTool, type AgentCard, type AgentRequest, type AgentResponse } from "@/lib/agent-types";
import { explain } from "@/lib/errors";
import { shortUsd } from "@/lib/format";
import { useAssistantSession, withinLimits } from "@/lib/session";

interface Msg {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards?: AgentCard[];
  failed?: boolean;
}

const EXAMPLES = [
  "How much did I spend this week?",
  "Send @ben $12 for lunch",
  "Split $84 dinner with @ines and @theo",
  "Pay @nadia $50 every month",
];

const storeKey = (account: string) => `ioniq.chat.v1.${account.toLowerCase()}`;

export default function Assistant() {
  const profile = useProfile();
  const { refresh } = useIoniq();
  const toast = useToast();
  const activity = useActivity();
  const session = useAssistantSession();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const loaded = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // Keep the conversation on this phone between visits.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey(profile.account)) ?? "null") as { msgs: Msg[]; cards: Record<string, CardState> } | null;
      if (saved) {
        setMsgs(saved.msgs);
        // A card that was mid-flight when the page closed is shown as not confirmed.
        setCards(Object.fromEntries(Object.entries(saved.cards).map(([k, v]) => [k, v.phase === "busy" ? { phase: "idle" } : v])));
      }
    } catch {}
    loaded.current = true;
  }, [profile.account]);

  useEffect(() => {
    if (!loaded.current) return;
    localStorage.setItem(storeKey(profile.account), JSON.stringify({ msgs: msgs.slice(-40), cards }));
  }, [msgs, cards, profile.account]);

  const toBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const s = document.getElementById("scroller");
      s?.scrollTo({ top: s.scrollHeight, behavior: "smooth" });
    });
  }, []);

  useEffect(toBottom, [msgs.length, thinking, toBottom]);

  const status = session.data?.status ?? null;
  const key = session.data?.key ?? null;
  const limitsOn = Boolean(key && status?.active);

  async function ask(text: string, history: Msg[]) {
    setThinking(true);
    const now = new Date();
    const body: AgentRequest = {
      account: profile.account,
      messages: history.map((m) => ({
        role: m.role,
        content: m.text.trim() || "…",
        cards: m.cards?.map((c) => {
          const phase = cards[c.id]?.phase;
          return { ...cardToTool(c), outcome: phase === "done" ? "confirmed" : phase === "dismissed" ? "dismissed" : "pending" };
        }),
      })),
      activity: (activity.data ?? []).map((i) => ({
        time: i.time,
        direction: i.direction,
        amount: i.amount,
        who: i.counterpartyName,
        kind: i.kind,
        memo: i.memo,
      })),
      clock: {
        now: now.getTime(),
        startOfDay: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
        startOfMonth: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
        label: now.toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }),
      },
      limits: limitsOn ? { perTx: status!.perTxCap.toString(), remainingToday: status!.remainingToday.toString() } : null,
    };
    try {
      const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as Partial<AgentResponse> & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "The assistant couldn't answer. Please try again.");
      setMsgs((m) => [...m, { id: crypto.randomUUID(), role: "assistant", text: json.reply ?? "", cards: json.cards ?? [] }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: crypto.randomUUID(), role: "assistant", text: e instanceof Error ? e.message : "Something went wrong.", failed: true }]);
    } finally {
      setThinking(false);
    }
  }

  function send(text: string) {
    const t = text.trim();
    if (!t || thinking) return;
    const next = [...msgs.filter((m) => !m.failed), { id: crypto.randomUUID(), role: "user" as const, text: t }];
    setMsgs(next);
    setDraft("");
    void ask(t, next.slice(-16));
  }

  function retry() {
    const clean = msgs.filter((m) => !m.failed);
    const last = clean[clean.length - 1];
    if (!last || last.role !== "user") return;
    setMsgs(clean);
    void ask(last.text, clean.slice(-16));
  }

  async function confirm(card: AgentCard) {
    setCards((c) => ({ ...c, [card.id]: { phase: "busy", stage: null } }));
    try {
      const plan = await planCard(card, profile);
      const hash = await runPlan(plan, profile, key, status, (stage) => setCards((c) => ({ ...c, [card.id]: { phase: "busy", stage } })));
      setCards((c) => ({ ...c, [card.id]: { phase: "done", hash, href: plan.href } }));
      refresh();
      void session.refetch();
    } catch (e) {
      setCards((c) => ({ ...c, [card.id]: { phase: "idle" } }));
      toast(explain(e), "bad");
    }
  }

  function reset() {
    setMsgs([]);
    setCards({});
    input.current?.focus();
  }

  const empty = msgs.length === 0;

  return (
    <main className="flex min-h-full flex-col">
      <LargeTitle
        right={
          !empty && (
            <button type="button" onClick={reset} className="orb size-10" aria-label="New conversation">
              <ArrowCounterClockwise size={18} />
            </button>
          )
        }
      >
        Assistant
      </LargeTitle>

      <Link href="/limits" className="card -mt-1 flex items-center gap-3 py-3 pr-3 pl-4">
        <ShieldCheck size={22} weight={limitsOn ? "fill" : "regular"} className={limitsOn ? "text-up" : "text-fg-2"} />
        <span className="min-w-0 flex-1 text-[15px] leading-snug">
          {session.isPending ? (
            <span className="text-fg-3">Checking limits</span>
          ) : limitsOn ? (
            <>
              One tap up to {shortUsd(status!.perTxCap)}
              <span className="text-fg-2"> · {shortUsd(status!.remainingToday)} left today</span>
            </>
          ) : (
            <>
              Face ID for every payment<span className="text-fg-2"> · Set limits</span>
            </>
          )}
        </span>
        <CaretRight size={16} className="text-fg-3" />
      </Link>

      {empty ? (
        <section className="mt-10">
          <IonMark size={44} />
          <h2 className="display mt-5 text-[26px] leading-tight">Pay, split or ask about your money.</h2>
          <p className="mt-2 text-[17px] leading-snug text-fg-2">I show you every payment first. Nothing moves until you confirm.</p>
          <div className="card rows mt-6 overflow-hidden">
            {EXAMPLES.map((e) => (
              <button key={e} type="button" onClick={() => send(e)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-[17px] active:bg-white/[0.04]">
                <span className="flex-1">{e}</span>
                <ArrowUp size={16} className="rotate-45 text-fg-3" />
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="mt-6 grid gap-5" aria-live="polite">
          {msgs.map((m, i) =>
            m.role === "user" ? (
              <motion.p
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 520, damping: 44 }}
                className="ml-auto max-w-[82%] rounded-[22px] rounded-br-[8px] bg-raised px-4 py-2.5 text-[17px] leading-snug whitespace-pre-wrap"
              >
                {m.text}
              </motion.p>
            ) : (
              <motion.div key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="grid gap-3">
                <div className="flex items-start gap-3">
                  <IonMark size={26} className={clsx("mt-px shrink-0", msgs[i - 1]?.role === "assistant" && "invisible")} />
                  <div className="min-w-0 flex-1">
                    <p className={clsx("text-[17px] leading-[1.45] whitespace-pre-wrap", m.failed && "text-fg-2")}>{m.text}</p>
                    {m.failed && i === msgs.length - 1 && (
                      <button type="button" onClick={retry} className="mt-1.5 text-[15px] font-semibold">
                        Try again
                      </button>
                    )}
                  </div>
                </div>
                {m.cards?.map((c) => (
                  <ActionCard
                    key={c.id}
                    card={c}
                    state={cards[c.id] ?? { phase: "idle" }}
                    oneTap={Boolean(key) && c.kind !== "recurring" && withinLimits(status, c.kind === "pay" ? BigInt(c.amount) : 0n)}
                    onConfirm={() => void confirm(c)}
                    onDismiss={() => setCards((s) => ({ ...s, [c.id]: { phase: "dismissed" } }))}
                  />
                ))}
              </motion.div>
            ),
          )}
          <AnimatePresence>
            {thinking && (
              <motion.div key="thinking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                <IonMark size={26} />
                <span className="flex gap-1.5" aria-label="Thinking">
                  {[0, 1, 2].map((d) => (
                    <motion.span
                      key={d}
                      className="size-[7px] rounded-full bg-fg-2"
                      animate={{ opacity: [0.2, 1, 0.2] }}
                      transition={{ duration: 1.1, repeat: Infinity, delay: d * 0.16 }}
                    />
                  ))}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      <div className="h-[84px] shrink-0" aria-hidden />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className="fixed inset-x-0 bottom-[calc(max(var(--sab),14px)+76px)] z-40 px-4"
      >
        <div className="glass flex h-[56px] items-center gap-2 rounded-full pr-2 pl-5">
          <input
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask ioniq"
            aria-label="Message the assistant"
            maxLength={500}
            enterKeyHint="send"
            className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-fg-3"
          />
          <button type="submit" disabled={!draft.trim() || thinking} className="orb orb-white size-10 disabled:opacity-35" aria-label="Send">
            <ArrowUp size={18} weight="bold" />
          </button>
        </div>
      </form>
    </main>
  );
}
