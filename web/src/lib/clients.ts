import { createPublicClient, http } from "viem";
import { chain, upstreamRpc } from "./config";

/** Reads only. In the browser every call goes through our /api/rpc proxy (read methods only). */
export const publicClient = createPublicClient({
  chain,
  transport: http(typeof window === "undefined" ? upstreamRpc : "/api/rpc", { batch: { wait: 10 } }),
  pollingInterval: 1_000,
});
