import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { AGENT_TOOLS, type AgentActivity, type AgentCardEcho, type AgentMessage, type AgentRequest } from "@/lib/agent-types";
import { agentConfigured, runAgent } from "@/lib/server/agent";
import { clientIp, limited } from "@/lib/server/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const isUnits = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);
const isMs = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** POST { account, messages, activity, clock, limits } → { reply, cards }. Reads only; it never sends money. */
export async function POST(req: Request) {
  if (!agentConfigured) return fail("The assistant isn't set up on this server yet.", 503);
  if (limited(`agent:${clientIp(req)}`, 20)) return fail("You're going a little fast. Try again in a minute.", 429);

  const body = (await req.json().catch(() => null)) as Partial<AgentRequest> | null;
  if (!body || typeof body.account !== "string" || !isAddress(body.account)) return fail("Malformed request.");
  if (limited(`agent-acct:${body.account.toLowerCase()}`, 20)) return fail("You're going a little fast. Try again in a minute.", 429);

  const messages: AgentMessage[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m): m is AgentMessage => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
    .slice(-16)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1_500),
      cards:
        m.role === "assistant" && Array.isArray(m.cards)
          ? m.cards
              .filter(
                (c): c is AgentCardEcho =>
                  (AGENT_TOOLS as readonly string[]).includes(c?.tool) &&
                  ["confirmed", "dismissed", "pending"].includes(c?.outcome) &&
                  typeof c.args === "object" &&
                  c.args !== null &&
                  JSON.stringify(c.args).length <= 2_000,
              )
              .slice(0, 3)
          : undefined,
    }));
  if (messages.length === 0 || messages[messages.length - 1]!.role !== "user") return fail("Say something first.");

  const activity: AgentActivity[] = (Array.isArray(body.activity) ? body.activity : [])
    .filter((a) => a && isMs(a.time) && (a.direction === "in" || a.direction === "out") && isUnits(a.amount))
    .slice(0, 40)
    .map((a) => ({
      time: a.time,
      direction: a.direction,
      amount: a.amount,
      who: typeof a.who === "string" ? a.who.slice(0, 20) : undefined,
      kind: typeof a.kind === "string" ? a.kind.slice(0, 12) : "payment",
      memo: typeof a.memo === "string" ? a.memo.slice(0, 60) : undefined,
    }));

  const c = body.clock;
  const now = Date.now();
  const clock =
    c && isMs(c.now) && isMs(c.startOfDay) && isMs(c.startOfMonth) && typeof c.label === "string"
      ? { now: c.now, startOfDay: c.startOfDay, startOfMonth: c.startOfMonth, label: c.label.slice(0, 60) }
      : { now, startOfDay: now - 86_400_000, startOfMonth: now - 30 * 86_400_000, label: new Date(now).toUTCString() };
  const limits = body.limits && isUnits(body.limits.perTx) && isUnits(body.limits.remainingToday) ? body.limits : null;

  try {
    return NextResponse.json(await runAgent({ account: body.account, messages, activity, clock, limits }));
  } catch (e) {
    console.error("[agent]", e);
    return fail(e instanceof Error && e.message.startsWith("The assistant") ? e.message : "The assistant couldn't answer. Please try again.", 502);
  }
}
