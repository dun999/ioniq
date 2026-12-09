import { isAddress, type Address, type Chain } from "viem";
import { aevumFork, aevumTestnet, localAnvil, TUSD8_ADDRESS } from "@aevum-kit/aevum";

/**
 * Which chain this build talks to, and where the ioniq contracts live on it.
 * NEXT_PUBLIC_* values are inlined at build time, so they're written out in full.
 *   aevum = QDay Aevum testnet (44005) · fork = `make fork` (440050, real tUSD8) · local = `make anvil`
 */
export type ChainKey = "aevum" | "fork" | "local";

const chains: Record<ChainKey, Chain> = { aevum: aevumTestnet, fork: aevumFork, local: localAnvil };
const requested = (process.env.NEXT_PUBLIC_CHAIN ?? "aevum").trim() as ChainKey;

export const chainKey: ChainKey = requested in chains ? requested : "aevum";
export const chain: Chain = chains[chainKey];
/** Server-side RPC. Browsers go through /api/rpc instead, so a phone on the LAN can reach a local fork. */
export const upstreamRpc: string = process.env.RPC_URL?.trim() || chain.rpcUrls.default.http[0]!;

const addr = (v: string | undefined): Address | undefined => (v && isAddress(v.trim()) ? (v.trim() as Address) : undefined);

export const contracts = {
  token: addr(process.env.NEXT_PUBLIC_TOKEN) ?? TUSD8_ADDRESS,
  factory: addr(process.env.NEXT_PUBLIC_FACTORY),
  names: addr(process.env.NEXT_PUBLIC_NAMES),
  invoices: addr(process.env.NEXT_PUBLIC_INVOICES),
  groups: addr(process.env.NEXT_PUBLIC_GROUPS),
};

export type IoniqContracts = { token: Address; factory: Address; names: Address; invoices: Address; groups: Address };

/** The contract addresses, or a clear error saying which env var is missing. */
export function ioniq(): IoniqContracts {
  const missing = (["factory", "names", "invoices", "groups"] as const).filter((k) => !contracts[k]);
  if (missing.length) {
    throw new Error(
      `ioniq contracts not configured: set ${missing.map((k) => `NEXT_PUBLIC_${k.toUpperCase()}`).join(", ")} in web/.env.local (see tools/env-from-deployment.mjs).`,
    );
  }
  return contracts as IoniqContracts;
}

export const deployBlock = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK?.trim() || "0");
export const explorerUrl = "https://explorer-test.qday.info";
export const hasExplorer = chainKey === "aevum";
export const networkLabel = chainKey === "aevum" ? "Aevum testnet" : chainKey === "fork" ? "Local Aevum fork" : "Local chain";

/** Dev only: a software passkey so flows can be tested without Face ID. Never on the real testnet. */
export const devAuthenticator = process.env.NEXT_PUBLIC_DEV_AUTHENTICATOR === "1" && chainKey !== "aevum";

export const txUrl = (hash: string) => (hasExplorer ? `${explorerUrl}/tx/${hash}` : undefined);
export const addressUrl = (a: string) => (hasExplorer ? `${explorerUrl}/address/${a}` : undefined);
