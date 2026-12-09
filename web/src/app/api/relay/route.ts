import { NextResponse } from "next/server";
import { BaseError, ContractFunctionRevertedError, isAddress, isHex, type Address, type Hex } from "viem";
import { ioniqAccountAbi, ioniqFactoryAbi } from "@/lib/abis";
import { chainKey, ioniq } from "@/lib/config";
import { explain, messageForError } from "@/lib/errors";
import { clientIp, countTx, limited, overDailyLimit } from "@/lib/server/limits";
import { innerErrorsAbi, serverAccount, serverClient, walletFor } from "@/lib/server/wallets";

/**
 * The ioniq relayer: submits transactions users have signed, and pays the gas, so nobody ever needs
 * tQDAY. Rails (structure adapted from the Aevum Starter Kit relayer, MIT):
 *  1. Only four things: create an account (factory), run a passkey-signed batch, run a session-key
 *     batch, or trigger a due recurring payment. Only on accounts our factory created.
 *  2. Signatures are checked by the account contract itself, so the relayer can't move anyone's money;
 *     at worst it refuses to send.
 *  3. Simulated first: a bad signature, a broken limit or an empty balance costs no gas.
 *  4. Rate limits per IP and per account, and a daily cap on transactions (in memory, see limits.ts).
 */
export const runtime = "nodejs";

const MAX_CALLS = 8;
const MAX_DEADLINE_SECONDS = 15 * 60;
const isDev = process.env.NODE_ENV !== "production";
const accountAbi = [...ioniqAccountAbi, ...innerErrorsAbi];

type WireCall = { target: Address; value: bigint; data: Hex };

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const isB32 = (v: unknown): v is Hex => typeof v === "string" && isHex(v) && v.length === 66;
const isUint = (v: unknown): v is string => typeof v === "string" && /^\d{1,78}$/.test(v);

function parseCalls(v: unknown): WireCall[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_CALLS) return null;
  const out: WireCall[] = [];
  for (const c of v) {
    if (!c || typeof c !== "object") return null;
    const { target, value, data } = c as Record<string, unknown>;
    if (typeof target !== "string" || !isAddress(target)) return null;
    if (value !== "0") return null; // ioniq never moves native tQDAY
    if (typeof data !== "string" || !isHex(data) || data.length > 20_000) return null;
    out.push({ target, value: 0n, data });
  }
  return out;
}

function parseDeadline(v: unknown): bigint | null {
  if (!isUint(v)) return null;
  const d = BigInt(v);
  const now = BigInt(Math.floor(Date.now() / 1000));
  return d > now && d <= now + BigInt(MAX_DEADLINE_SECONDS) ? d : null;
}

async function isIoniqAccount(a: unknown): Promise<boolean> {
  if (typeof a !== "string" || !isAddress(a)) return false;
  return serverClient.readContract({ address: ioniq().factory, abi: ioniqFactoryAbi, functionName: "isAccount", args: [a] });
}

function revertMessage(e: unknown): string | undefined {
  if (!(e instanceof BaseError)) return undefined;
  const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
  if (revert instanceof ContractFunctionRevertedError) {
    const known = messageForError(revert.data?.errorName);
    if (known) return known;
    if (revert.reason && /exceeds balance|insufficient/i.test(revert.reason)) return messageForError("ERC20InsufficientBalance");
    if (revert.reason) return revert.reason;
  }
  return undefined;
}

export async function GET() {
  const relayer = serverAccount("RELAYER_PRIVATE_KEY");
  return NextResponse.json({ enabled: Boolean(relayer), relayer: relayer?.address ?? null, chain: chainKey });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (limited(`relay-ip:${ip}`, 20)) return fail("Too many requests. Wait a minute.", 429);

  const relayer = serverAccount("RELAYER_PRIVATE_KEY");
  if (!relayer) {
    return fail(
      isDev ? "Relayer is off: set RELAYER_PRIVATE_KEY in web/.env.local (anvil keys only on local chains)." : "ioniq is offline for a moment. Please try again soon.",
      503,
    );
  }
  if (overDailyLimit()) return fail("ioniq is very busy today. Please try again later.", 503);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid request.");
  }

  const contracts = ioniq();
  const wallet = walletFor(relayer);

  try {
    switch (body.kind) {
      case "create": {
        const { qx, qy } = body;
        if (!isB32(qx) || !isB32(qy)) return fail("Malformed request.");
        if (limited(`create-ip:${ip}`, 5)) return fail("Too many new accounts from here. Wait a minute.", 429);
        const account = await serverClient.readContract({ address: contracts.factory, abi: ioniqFactoryAbi, functionName: "getAddress", args: [qx, qy] });
        const exists = await serverClient.readContract({ address: contracts.factory, abi: ioniqFactoryAbi, functionName: "isAccount", args: [account] });
        if (exists) return NextResponse.json({ hash: null, account });
        const call = {
          account: relayer,
          address: contracts.factory,
          abi: [...ioniqFactoryAbi, ...ioniqAccountAbi.filter((x) => x.type === "error")],
          functionName: "createAccount",
          args: [qx, qy],
        } as const;
        await serverClient.simulateContract(call);
        const hash = await wallet.writeContract({ ...call, type: "legacy" });
        countTx();
        return NextResponse.json({ hash, account });
      }

      case "passkey": {
        const calls = parseCalls(body.calls);
        const deadline = parseDeadline(body.deadline);
        const auth = body.auth as Record<string, unknown> | undefined;
        if (!calls || !deadline || !auth) return fail("Malformed request.");
        const { authenticatorData, clientDataSuffix, r, s } = auth;
        if (
          !(typeof authenticatorData === "string" && isHex(authenticatorData) && authenticatorData.length <= 2_050) ||
          !(typeof clientDataSuffix === "string" && clientDataSuffix.length <= 1_024) ||
          !isB32(r) || !isB32(s)
        ) {
          return fail("Malformed request.");
        }
        if (!(await isIoniqAccount(body.account))) return fail("That isn't an ioniq account.");
        const account = body.account as Address;
        if (limited(`relay-acct:${account.toLowerCase()}`, 12)) return fail("Slow down a little, then try again.", 429);
        const call = {
          account: relayer,
          address: account,
          abi: accountAbi,
          functionName: "executeWithPasskey",
          args: [calls, deadline, { authenticatorData, clientDataSuffix, r, s }],
        } as const;
        await serverClient.simulateContract(call);
        const hash = await wallet.writeContract({ ...call, type: "legacy" });
        countTx();
        return NextResponse.json({ hash });
      }

      case "session": {
        const calls = parseCalls(body.calls);
        const deadline = parseDeadline(body.deadline);
        const { keyId, r, s } = body;
        if (!calls || !deadline || !isB32(keyId) || !isB32(r) || !isB32(s)) return fail("Malformed request.");
        if (!(await isIoniqAccount(body.account))) return fail("That isn't an ioniq account.");
        const account = body.account as Address;
        if (limited(`relay-acct:${account.toLowerCase()}`, 12)) return fail("Slow down a little, then try again.", 429);
        const call = {
          account: relayer,
          address: account,
          abi: accountAbi,
          functionName: "executeWithSession",
          args: [keyId, calls, deadline, r, s],
        } as const;
        await serverClient.simulateContract(call);
        const hash = await wallet.writeContract({ ...call, type: "legacy" });
        countTx();
        return NextResponse.json({ hash });
      }

      case "runSchedule": {
        const { id } = body;
        if (!isUint(id)) return fail("Malformed request.");
        if (!(await isIoniqAccount(body.account))) return fail("That isn't an ioniq account.");
        const call = {
          account: relayer,
          address: body.account as Address,
          abi: accountAbi,
          functionName: "runSchedule",
          args: [BigInt(id)],
        } as const;
        await serverClient.simulateContract(call);
        const hash = await wallet.writeContract({ ...call, type: "legacy" });
        countTx();
        return NextResponse.json({ hash });
      }

      default:
        return fail("Unknown request.");
    }
  } catch (e) {
    if (e instanceof BaseError && /insufficient funds/i.test(e.message)) {
      console.error("[relay] relayer is out of gas", relayer.address);
      return fail("ioniq is busy right now. Please try again in a moment.", 503);
    }
    const known = revertMessage(e);
    if (!known) console.error("[relay]", e instanceof BaseError ? e.shortMessage : e);
    return fail(known ?? explain(e));
  }
}
