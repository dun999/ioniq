import { getLogsChunked } from "@aevum-kit/aevum";
import { decodeEventLog, getAbiItem, pad, toEventSelector, type Address, type Hex } from "viem";
import { ioniqInvoicesAbi, ioniqNamesAbi } from "@/lib/abis";
import { deployBlock, explorerUrl, hasExplorer, ioniq } from "@/lib/config";
import { parseMeta, type InvoiceRecord } from "@/lib/invoices";
import { serverClient } from "@/lib/server/wallets";

const created = getAbiItem({ abi: ioniqInvoicesAbi, name: "InvoiceCreated" });
const paid = getAbiItem({ abi: ioniqInvoicesAbi, name: "InvoicePaid" });
type Filter = { id: Hex } | { merchant: Address };
type Event = typeof created | typeof paid;
interface Entry {
  id: Hex;
  block: bigint;
  index: number;
  hash: Hex;
  meta?: string;
  paidBy?: Address;
}

async function rpcEntries(event: Event, filter: Filter, fromBlock: bigint, toBlock: bigint): Promise<Entry[]> {
  const logs = await getLogsChunked(serverClient, { address: ioniq().invoices, event, args: filter, fromBlock, toBlock });
  return logs.map(log => ({
    id: log.args.id!, block: log.blockNumber!, index: log.logIndex!, hash: log.transactionHash!,
    meta: "meta" in log.args ? log.args.meta : undefined,
    paidBy: "paidBy" in log.args ? log.args.paidBy : undefined,
  }));
}

// Blockscout serves older indexed logs. Read the latest blocks from RPC to include newly mined payments.
async function history(event: Event, filter: Filter, latest: bigint): Promise<Entry[]> {
  if (!hasExplorer || latest - deployBlock < 3000n) return rpcEntries(event, filter, deployBlock, latest);
  const recent = latest - 2999n;
  const topic = "id" in filter ? 1 : event === created ? 2 : 3;
  const query = new URLSearchParams({
    module: "logs", action: "getLogs", address: ioniq().invoices, fromBlock: String(deployBlock), toBlock: String(recent - 1n),
    topic0: toEventSelector(event), [`topic${topic}`]: pad("id" in filter ? filter.id : filter.merchant),
    [`topic0_${topic}_opr`]: "and",
  });
  async function older(): Promise<Entry[]> {
    try {
      const res = await fetch(`${explorerUrl}/api?${query}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error();
      const body = await res.json() as { status: string; message: string; result: { data: Hex; topics: Hex[]; blockNumber: Hex; logIndex: Hex; transactionHash: Hex }[] };
      if (body.status === "0" && /no (logs|records) found/i.test(body.message)) return [];
      // A full page may be truncated. Recover the complete range from the RPC in that case.
      if (body.status !== "1" || !Array.isArray(body.result) || body.result.length >= 1000) throw new Error();
      return body.result.map(log => {
        const { args } = decodeEventLog({ abi: [event], data: log.data, topics: log.topics.filter(Boolean) as [Hex, ...Hex[]] });
        return { id: args.id, meta: "meta" in args ? args.meta : undefined, paidBy: "paidBy" in args ? args.paidBy : undefined, block: BigInt(log.blockNumber), index: Number(log.logIndex), hash: log.transactionHash };
      });
    } catch {
      return rpcEntries(event, filter, deployBlock, recent - 1n);
    }
  }
  const [archived, current] = await Promise.all([older(), rpcEntries(event, filter, recent, latest)]);
  return [...archived, ...current];
}

export async function readInvoices(filter: Filter): Promise<InvoiceRecord[]> {
  const { invoices, names } = ioniq();
  // Pin reads to one fresh block so the receipt and its Paid state arrive together.
  const blockNumber = await serverClient.getBlockNumber({ cacheTime: 0 });
  const [creations, payments] = await Promise.all([history(created, filter, blockNumber), history(paid, filter, blockNumber)]);
  const paidWith = new Map(payments.map(p => [p.id, p]));
  creations.sort((a, b) => Number(b.block - a.block) || b.index - a.index);
  if (!creations.length) return [];
  const states = await serverClient.multicall({
    deployless: !serverClient.chain.contracts?.multicall3,
    allowFailure: false, blockNumber,
    contracts: creations.map(({ id }) => ({ address: invoices, abi: ioniqInvoicesAbi, functionName: "getInvoice", args: [id] } as const)),
  });
  const payers = [...new Set(payments.map(p => p.paidBy).filter((a): a is Address => !!a))];
  const [merchantName, ...payerNames] = await serverClient.multicall({
    deployless: !serverClient.chain.contracts?.multicall3,
    allowFailure: false, blockNumber,
    contracts: [states[0].merchant, ...payers].map(account => ({ address: names, abi: ioniqNamesAbi, functionName: "nameOf", args: [account] } as const)),
  });
  const nameOf = new Map(payers.map((a, i) => [a, payerNames[i] ?? ""]));
  return creations.map((event, index) => {
    const state = states[index];
    return {
      id: event.id, merchant: state.merchant, merchantName, payer: state.payer, amount: state.amount.toString(),
      createdAt: Number(state.createdAt), dueAt: Number(state.dueAt), paidAt: Number(state.paidAt),
      status: state.status === 2 ? "Paid" : state.status === 3 ? "Cancelled" : "Open",
      paidHash: paidWith.get(event.id)?.hash ?? null, meta: parseMeta(event.meta ?? "", state.amount),
      paidBy: paidWith.get(event.id)?.paidBy ?? null, paidByName: nameOf.get(paidWith.get(event.id)?.paidBy!) ?? "",
    };
  });
}
