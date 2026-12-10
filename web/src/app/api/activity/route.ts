import { NextResponse } from "next/server";
import { decodeEventLog, isAddress, parseAbiItem, type Address, type Hex, type Log } from "viem";
import { getLogsChunked } from "@aevum-kit/aevum";
import { ioniqAccountAbi, ioniqGroupsAbi, ioniqInvoicesAbi, ioniqNamesAbi } from "@/lib/abis";
import { deployBlock, explorerUrl, hasExplorer, ioniq } from "@/lib/config";
import { clientIp, limited } from "@/lib/server/limits";
import { serverAccount, serverClient } from "@/lib/server/wallets";
import { readInvoices } from "../invoices/history";

/**
 * GET /api/activity?account=0x…  The account's money movements, newest first, in plain terms.
 *
 * Aevum makes a block per second and eth_getLogs covers 1,000 blocks at most, so history comes from the
 * explorer's API and only the newest blocks from RPC (on a local fork, RPC from the deploy block).
 * Each transfer is then labelled from its receipt: a payment with a note, an invoice, a split, a pot…
 */
export const runtime = "nodejs";

export type ActivityKind = "payment" | "invoice" | "request" | "split" | "pot" | "refund" | "recurring" | "welcome" | "transfer";

export interface ActivityItem {
  id: string;
  hash: Hex;
  time: number;
  direction: "in" | "out";
  amount: string;
  counterparty: Address;
  counterpartyName?: string;
  kind: ActivityKind;
  memo?: string;
}

const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const RPC_WINDOW = 3_000n;
const MAX_ITEMS = 40;
const decodeAbis = [ioniqAccountAbi, ioniqInvoicesAbi, ioniqGroupsAbi] as const;

interface RawTransfer {
  hash: Hex;
  logIndex: number;
  block: bigint;
  from: Address;
  to: Address;
  value: bigint;
  time?: number;
}

const blockTimes = new Map<bigint, number>();

async function rpcTransfers(account: Address, token: Address): Promise<RawTransfer[]> {
  const latest = await serverClient.getBlockNumber();
  let from = deployBlock > 0n ? deployBlock : latest - RPC_WINDOW;
  if (hasExplorer && latest - from > RPC_WINDOW) from = latest - RPC_WINDOW;
  if (from < 0n) from = 0n;
  const [outLogs, inLogs] = await Promise.all([
    getLogsChunked(serverClient, { address: token, event: transferEvent, args: { from: account }, fromBlock: from, toBlock: latest }),
    getLogsChunked(serverClient, { address: token, event: transferEvent, args: { to: account }, fromBlock: from, toBlock: latest }),
  ]);
  return [...outLogs, ...inLogs].map((l) => ({
    hash: l.transactionHash!,
    logIndex: l.logIndex!,
    block: l.blockNumber!,
    from: l.args.from!,
    to: l.args.to!,
    value: l.args.value!,
  }));
}

async function explorerTransfers(account: Address, token: Address): Promise<RawTransfer[]> {
  if (!hasExplorer) return [];
  try {
    const res = await fetch(`${explorerUrl}/api/v2/addresses/${account}/token-transfers?type=ERC-20`, {
      signal: AbortSignal.timeout(6_000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      items?: { transaction_hash: Hex; log_index: number; block_number: number; from: { hash: Address }; to: { hash: Address }; total?: { value?: string }; token?: { address_hash?: string; address?: string }; timestamp?: string }[];
    };
    return (json.items ?? [])
      .filter((i) => (i.token?.address_hash ?? i.token?.address ?? "").toLowerCase() === token.toLowerCase())
      .map((i) => ({
        hash: i.transaction_hash,
        logIndex: i.log_index,
        block: BigInt(i.block_number),
        from: i.from.hash,
        to: i.to.hash,
        value: BigInt(i.total?.value ?? "0"),
        time: i.timestamp ? Date.parse(i.timestamp) : undefined,
      }));
  } catch {
    return [];
  }
}

async function timeOf(block: bigint): Promise<number> {
  const cached = blockTimes.get(block);
  if (cached) return cached;
  const b = await serverClient.getBlock({ blockNumber: block });
  const t = Number(b.timestamp) * 1000;
  blockTimes.set(block, t);
  return t;
}

type Decoded = { eventName: string; args: Record<string, unknown> };

// Requests (QR / link) and invoices share one contract. Only the creation event says which it was,
// and that never changes, so remember the answer per ID.
const invoiceKinds = new Map<string, "invoice" | "request">();
async function invoiceKind(id: Hex): Promise<"invoice" | "request"> {
  const known = invoiceKinds.get(id);
  if (known) return known;
  const [record] = await readInvoices({ id }).catch(() => []);
  if (!record) return "invoice";
  const kind = record.meta.kind;
  invoiceKinds.set(id, kind);
  return kind;
}

function decode(log: Log): Decoded | null {
  for (const abi of decodeAbis) {
    try {
      return decodeEventLog({ abi, data: log.data, topics: log.topics }) as unknown as Decoded;
    } catch {
      // not from this contract
    }
  }
  return null;
}

/** Labels one transfer using the other events in its transaction. */
function classify(t: RawTransfer, account: Address, events: Decoded[], groups: Address, faucet?: { address: Address }): Pick<ActivityItem, "kind" | "memo"> {
  const me = account.toLowerCase();
  const out = t.from.toLowerCase() === me;
  const other = (out ? t.to : t.from).toLowerCase();
  for (const e of events) {
    const a = e.args;
    switch (e.eventName) {
      case "PaymentSent":
        if (String(a.to).toLowerCase() === t.to.toLowerCase() && a.amount === t.value) {
          return { kind: "payment", memo: (a.memo as string) || undefined };
        }
        break;
      case "InvoicePaid":
        return { kind: "invoice" };
      case "SharePaid":
        return { kind: "split" };
      case "Contributed":
      case "PotReleased":
        return { kind: "pot" };
      case "Refunded":
        return { kind: "refund" };
      case "ScheduleRun":
        return { kind: "recurring" };
    }
  }
  if (other === groups.toLowerCase()) return { kind: "pot" };
  if (faucet && other === faucet.address.toLowerCase()) return { kind: "welcome", memo: "Welcome to ioniq" };
  return { kind: "transfer" };
}

async function labelled(c: Pick<ActivityItem, "kind" | "memo">, events: Decoded[]): Promise<Pick<ActivityItem, "kind" | "memo">> {
  const id = c.kind === "invoice" ? events.find(e => e.eventName === "InvoicePaid")?.args.id : undefined;
  return typeof id === "string" ? { ...c, kind: await invoiceKind(id as Hex) } : c;
}

export async function GET(req: Request) {
  if (limited(`activity:${clientIp(req)}`, 60)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const account = new URL(req.url).searchParams.get("account");
  if (!account || !isAddress(account)) return NextResponse.json({ error: "Invalid account" }, { status: 400 });
  const { token, names, groups } = ioniq();

  const [fromRpc, fromExplorer] = await Promise.all([rpcTransfers(account, token), explorerTransfers(account, token)]);
  const byId = new Map<string, RawTransfer>();
  for (const t of [...fromExplorer, ...fromRpc]) byId.set(`${t.hash}:${t.logIndex}`, { ...byId.get(`${t.hash}:${t.logIndex}`), ...t });
  const transfers = [...byId.values()].sort((a, b) => Number(b.block - a.block) || b.logIndex - a.logIndex).slice(0, MAX_ITEMS);

  const hashes = [...new Set(transfers.map((t) => t.hash))];
  const receipts = new Map(
    await Promise.all(hashes.map(async (h) => [h, await serverClient.getTransactionReceipt({ hash: h }).catch(() => null)] as const)),
  );
  const counterparties = [...new Set(transfers.map((t) => (t.from.toLowerCase() === account.toLowerCase() ? t.to : t.from)))];
  const nameResults = await serverClient.multicall({
    deployless: !serverClient.chain.contracts?.multicall3,
    contracts: counterparties.map((c) => ({ address: names, abi: ioniqNamesAbi, functionName: "nameOf", args: [c] }) as const),
    allowFailure: true,
  });
  const nameMap = new Map(counterparties.map((c, i) => [c.toLowerCase(), (nameResults[i]?.result as string | undefined) || undefined]));
  const faucet = serverAccount("FAUCET_PRIVATE_KEY");

  const items: ActivityItem[] = await Promise.all(
    transfers.map(async (t) => {
      const out = t.from.toLowerCase() === account.toLowerCase();
      const counterparty = out ? t.to : t.from;
      const events = (receipts.get(t.hash)?.logs ?? []).map(decode).filter((d): d is Decoded => d !== null);
      return {
        id: `${t.hash}:${t.logIndex}`,
        hash: t.hash,
        time: t.time ?? (await timeOf(t.block)),
        direction: out ? "out" : "in",
        amount: t.value.toString(),
        counterparty,
        counterpartyName: nameMap.get(counterparty.toLowerCase()),
        ...(await labelled(classify(t, account, events, groups, faucet), events)),
      } satisfies ActivityItem;
    }),
  );
  return NextResponse.json({ items, updatedAt: Date.now() });
}
