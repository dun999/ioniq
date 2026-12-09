import { getLogsChunked } from "@aevum-kit/aevum";
import { decodeEventLog, getAbiItem, type Hex } from "viem";
import { ioniqGroupsAbi } from "@/lib/abis";
import { deployBlock, explorerUrl, hasExplorer, ioniq } from "@/lib/config";
import { serverClient } from "@/lib/server/wallets";

const split = getAbiItem({ abi: ioniqGroupsAbi, name: "SplitCreated" });
const pot = getAbiItem({ abi: ioniqGroupsAbi, name: "PotCreated" });
const contribution = getAbiItem({ abi: ioniqGroupsAbi, name: "Contributed" });
const events = [split, pot, contribution] as const;

async function rpc(fromBlock: bigint, toBlock: bigint, id?: Hex, kind?: string) {
  const options = { address: ioniq().groups, fromBlock, toBlock, args: id ? { id } : undefined };
  const [splits, pots, contributions] = await Promise.all([
    kind === "pot" ? [] : getLogsChunked(serverClient, { ...options, event: split }),
    kind === "split" ? [] : getLogsChunked(serverClient, { ...options, event: pot }),
    kind === "split" ? [] : getLogsChunked(serverClient, { ...options, event: contribution }),
  ]);
  return [...splits, ...pots, ...contributions];
}

interface RawLog { data: Hex; topics: [Hex, ...Hex[]]; blockNumber: string; logIndex: string }

async function historical(from: bigint, to: bigint, id?: Hex) {
  const url = new URL("/api", explorerUrl);
  url.search = new URLSearchParams({ module: "logs", action: "getLogs", address: ioniq().groups,
    fromBlock: String(from), toBlock: String(to), ...(id ? { topic1: id } : {}) }).toString();
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error("History unavailable");
  const page = await res.json() as { result: RawLog[] | string; status: string; message: string };
  if (page.status === "0" && /no (records|logs) found/i.test(page.message)) return [];
  // Fall back to chunked RPC for a capped or incomplete explorer response.
  if (page.status !== "1" || !Array.isArray(page.result) || page.result.length >= 1000) throw new Error("Incomplete history");
  return page.result.map(log => ({ ...log, blockNumber: BigInt(log.blockNumber), logIndex: Number(BigInt(log.logIndex)) }));
}

export async function groupHistory(latest: bigint, id?: Hex, kind?: string) {
  const recent = hasExplorer && latest - deployBlock > 3000n ? latest - 2999n : deployBlock;
  const [older, tail] = await Promise.all([
    recent > deployBlock ? historical(deployBlock, recent - 1n, id).catch(() => rpc(deployBlock, recent - 1n, id, kind)) : [],
    rpc(recent, latest, id, kind),
  ]);
  return [...older, ...tail].sort((a, b) => Number(b.blockNumber! - a.blockNumber!) || b.logIndex! - a.logIndex!).flatMap(log => {
    if (!events.some(event => event.name === ("eventName" in log ? log.eventName : undefined)) && "eventName" in log) return [];
    try {
      return [decodeEventLog({ abi: events, data: log.data, topics: log.topics })];
    } catch {
      // The explorer also returns payments, releases and refunds.
      return [];
    }
  });
}
