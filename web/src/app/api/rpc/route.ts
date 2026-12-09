import { NextResponse } from "next/server";
import { upstreamRpc } from "@/lib/config";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * Read-only JSON-RPC proxy for the browser. Keeps the app on one origin (a phone on the LAN can use a
 * local fork, no CORS) and refuses anything that writes: transactions only go through /api/relay.
 */
export const runtime = "nodejs";

const ALLOWED = new Set([
  "eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_getBalance", "eth_getCode", "eth_getLogs",
  "eth_getTransactionReceipt", "eth_getTransactionByHash", "eth_getBlockByNumber", "eth_estimateGas", "eth_gasPrice",
]);

type RpcReq = { jsonrpc: "2.0"; id: number | string | null; method: string; params?: unknown[] };

export async function POST(req: Request) {
  if (limited(`rpc:${clientIp(req)}`, 600)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  let body: RpcReq | RpcReq[];
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const batch = Array.isArray(body) ? body : [body];
  if (batch.length === 0 || batch.length > 50) return NextResponse.json({ error: "Bad batch size" }, { status: 400 });
  const refused = batch.find((r) => !r || typeof r.method !== "string" || !ALLOWED.has(r.method));
  if (refused) {
    return NextResponse.json({ jsonrpc: "2.0", id: refused?.id ?? null, error: { code: -32601, message: "Method not allowed" } });
  }
  const upstream = await fetch(upstreamRpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return new NextResponse(upstream.body, { status: upstream.status, headers: { "content-type": "application/json" } });
}
