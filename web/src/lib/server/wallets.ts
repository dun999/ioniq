import { createPublicClient, createWalletClient, http, isHex, parseAbi, type Hex } from "viem";
import { nonceManager, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { isAnvilAccount } from "@aevum-kit/aevum";
import { chain, chainKey, upstreamRpc } from "../config";
import { ioniqGroupsAbi, ioniqInvoicesAbi, ioniqNamesAbi } from "../abis";

export const serverClient = createPublicClient({ chain, transport: http(upstreamRpc) });

const cache = new Map<string, PrivateKeyAccount | null>();

/**
 * A server wallet from an env var. anvil's default keys are public, so they're refused on the real
 * testnet (bots would empty that wallet in seconds). One account object per process, so viem's nonce
 * manager hands out nonces to concurrent requests without collisions.
 */
export function serverAccount(envVar: "RELAYER_PRIVATE_KEY" | "FAUCET_PRIVATE_KEY"): PrivateKeyAccount | undefined {
  if (!cache.has(envVar)) {
    const raw = process.env[envVar]?.trim();
    const key = (raw?.startsWith("0x") ? raw : `0x${raw ?? ""}`) as Hex;
    let account = raw && isHex(key) && key.length === 66 ? privateKeyToAccount(key, { nonceManager }) : null;
    if (account && isAnvilAccount(account.address) && chainKey === "aevum") account = null;
    cache.set(envVar, account);
  }
  return cache.get(envVar) ?? undefined;
}

export function walletFor(account: PrivateKeyAccount) {
  return createWalletClient({ account, chain, transport: http(upstreamRpc) });
}

/** Errors the account's inner calls can bubble up, so reverts decode to names we can explain. */
export const innerErrorsAbi = [
  ...[...ioniqInvoicesAbi, ...ioniqGroupsAbi, ...ioniqNamesAbi].filter((x) => x.type === "error"),
  ...parseAbi([
    "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
    "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
    "error SafeERC20FailedOperation(address token)",
  ]),
];
