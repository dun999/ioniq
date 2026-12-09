import { isAddress, type Address, type Hex } from "viem";
import { ioniqNamesAbi } from "@/lib/abis";
import { hasExplorer, ioniq } from "@/lib/config";
import { groupAbi, sameAccount, type GroupItem, type Person, type PotDetail, type SplitDetail } from "@/lib/groups";
import { limited, clientIp } from "@/lib/server/limits";
import { serverClient } from "@/lib/server/wallets";
import { groupHistory } from "./history";

export const runtime = "nodejs";
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const account = query.get("account");
  const rawId = query.get("id");
  const kind = query.get("kind");
  if (rawId !== null && (!/^0x[0-9a-f]{64}$/i.test(rawId) || (kind !== "split" && kind !== "pot"))) return fail("Invalid group link.", 400);
  if (rawId === null && (!account || !isAddress(account))) return fail("Invalid account.", 400);
  if (limited(`groups:${clientIp(req)}`, 90)) return fail("Please try again in a minute.", 429);
  const id = rawId?.toLowerCase() as Hex | undefined;
  const block = await serverClient.getBlock({ blockTag: "latest" });
  const asOf = hasExplorer ? Number(block.timestamp) : Math.max(Number(block.timestamp), Math.floor(Date.now() / 1000));
  const events = await groupHistory(block.number, id, id ? kind! : undefined);
  const base = { address: ioniq().groups, abi: groupAbi, blockNumber: block.number } as const;
  const splitState = (id: Hex) => serverClient.readContract({ ...base, functionName: "getSplit", args: [id] });
  const potState = (id: Hex) => serverClient.readContract({ ...base, functionName: "getPot", args: [id] });
  const person = async (account: Address): Promise<Person> => {
    const name = await serverClient.readContract({ address: ioniq().names, abi: ioniqNamesAbi, functionName: "nameOf", args: [account], blockNumber: block.number });
    return { account, name: name || null };
  };
  const contributions = events.filter(e => e.eventName === "Contributed");
  if (id) {
    if (kind === "split") {
      const creation = events.find(e => e.eventName === "SplitCreated" && e.args.id === id);
      if (!creation || creation.eventName !== "SplitCreated") return fail("Split not found.", 404);
      const { members, shares, memo, payee } = creation.args;
      const [state, recipient, people] = await Promise.all([
        splitState(id), person(payee), Promise.all(members.map(async (account, i) => {
          const [who, paid] = await Promise.all([person(account), serverClient.readContract({ ...base, functionName: "hasPaid", args: [id, account] })]);
          return { ...who, amount: String(shares[i]), paid };
        })),
      ]);
      return Response.json({ id, memo, payee: recipient, paid: String(state.paidTotal), total: String(state.total), paidCount: state.paidCount, members: people } satisfies SplitDetail);
    }
    const creation = events.find(e => e.eventName === "PotCreated" && e.args.id === id);
    if (!creation || creation.eventName !== "PotCreated") return fail("Pot not found.", 404);
    const amounts = new Map<Address, bigint>();
    for (const { args } of contributions) if (args.id === id) amounts.set(args.contributor, (amounts.get(args.contributor) ?? 0n) + args.amount);
    const [state, beneficiary, contributors] = await Promise.all([
      potState(id), person(creation.args.beneficiary), Promise.all([...amounts].map(async ([account, amount]) => {
        const [who, current] = await Promise.all([person(account), serverClient.readContract({ ...base, functionName: "contributed", args: [id, account] })]);
        return { ...who, amount: String(amount), refunded: current === 0n };
      })),
    ]);
    return Response.json({ id, memo: creation.args.memo, beneficiary, goal: String(state.goal), raised: String(state.raised),
      deadline: Number(state.deadline), asOf, released: state.released, contributors } satisfies PotDetail);
  }

  const viewer = account as Address;
  const backed = new Set(contributions.filter(e => sameAccount(e.args.contributor, viewer)).map(e => e.args.id));
  const creations = events.filter(e => e.eventName !== "Contributed").filter(e => sameAccount(e.args.organizer, viewer) ||
    (e.eventName === "SplitCreated" ? e.args.members.some(m => sameAccount(m, viewer)) || sameAccount(e.args.payee, viewer) :
      backed.has(e.args.id) || sameAccount(e.args.beneficiary, viewer)));
  const items = await Promise.all(creations.map(async (e): Promise<GroupItem> => {
    const { id, memo } = e.args;
    if (e.eventName === "SplitCreated") {
      const s = await splitState(id);
      return { kind: "split", id, memo, total: String(s.total), paid: String(s.paidTotal), status: `${s.paidCount} of ${s.memberCount} paid` };
    }
    const p = await potState(id);
    const status = p.released ? "Sent" : p.raised >= p.goal ? "Goal reached" : Number(p.deadline) <= asOf ? "Ended" : "Collecting";
    return { kind: "pot", id, memo, total: String(p.goal), paid: String(p.raised), status };
  }));
  return Response.json({ items });
}
