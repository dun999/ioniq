import { NextResponse } from "next/server";
import { erc20Abi, isAddress, parseUnits, type Address } from "viem";
import { ioniqFactoryAbi } from "@/lib/abis";
import { ioniq } from "@/lib/config";
import { DECIMALS } from "@/lib/format";
import { clientIp, limited } from "@/lib/server/limits";
import { serverAccount, serverClient, walletFor } from "@/lib/server/wallets";

/**
 * Demo money: gives a brand-new ioniq account a little tUSD8 so first-time users can try a payment.
 * Once per account (in memory) and only while the account is empty. Testnet only, test tokens only.
 */
export const runtime = "nodejs";

const AMOUNT = parseUnits(process.env.FAUCET_AMOUNT?.trim() || "1", DECIMALS);
const claimed = new Set<string>();

export async function GET() {
  return NextResponse.json({ enabled: Boolean(serverAccount("FAUCET_PRIVATE_KEY")), amount: AMOUNT.toString() });
}

export async function POST(req: Request) {
  if (limited(`faucet-ip:${clientIp(req)}`, 3)) return NextResponse.json({ error: "Try again in a minute." }, { status: 429 });
  const faucet = serverAccount("FAUCET_PRIVATE_KEY");
  if (!faucet) return NextResponse.json({ error: "Demo money isn't available right now." }, { status: 503 });

  const { account } = (await req.json().catch(() => ({}))) as { account?: string };
  if (!account || !isAddress(account)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { factory, token } = ioniq();
  const key = account.toLowerCase();
  if (claimed.has(key)) return NextResponse.json({ error: "You've already received your demo money." }, { status: 409 });

  const isAccount = await serverClient.readContract({ address: factory, abi: ioniqFactoryAbi, functionName: "isAccount", args: [account as Address] });
  if (!isAccount) return NextResponse.json({ error: "That isn't an ioniq account." }, { status: 400 });
  const balance = await serverClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account as Address] });
  if (balance > 0n) return NextResponse.json({ error: "Demo money is only for empty accounts." }, { status: 409 });

  claimed.add(key);
  try {
    const hash = await walletFor(faucet).writeContract({
      address: token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [account as Address, AMOUNT],
      type: "legacy",
    });
    return NextResponse.json({ hash, amount: AMOUNT.toString() });
  } catch (e) {
    claimed.delete(key);
    console.error("[faucet]", e);
    return NextResponse.json({ error: "Demo money ran out for now." }, { status: 503 });
  }
}
