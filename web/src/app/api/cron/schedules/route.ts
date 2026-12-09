import { getLogsChunked } from "@aevum-kit/aevum";
import { getAbiItem, type Address } from "viem";
import { ioniqAccountAbi, ioniqFactoryAbi } from "@/lib/abis";
import { deployBlock, ioniq } from "@/lib/config";
import { countTx, overDailyLimit } from "@/lib/server/limits";
import { serverAccount, serverClient, walletFor } from "@/lib/server/wallets";

export const runtime = "nodejs";

const created = getAbiItem({ abi: ioniqFactoryAbi, name: "AccountCreated" });
const BLOCKS_PER_PASS = 4_000n;
const ACCOUNTS_PER_PASS = 24;
const IDS_PER_ACCOUNT = 4n;
const MAX_SUBMISSIONS = 8;

// Rebuilt from factory events after a restart. Both cursors rotate so large accounts
// and a backlog of failing payments cannot permanently hide other schedules.
let nextBlock = deployBlock;
const accounts: Address[] = [];
const nextId = new Map<Address, bigint>();
let accountIndex = 0;
let running = false;

async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const relayer = serverAccount("RELAYER_PRIVATE_KEY");
  if (!relayer) return Response.json({ error: "Relayer unavailable" }, { status: 503 });
  if (running) return Response.json({ busy: true, submitted: [] }, { status: 202 });
  running = true;
  const submitted: { account: Address; id: string; hash: string }[] = [];
  let checked = 0;
  let due = 0;
  let failed = 0;
  try {
    const head = await serverClient.getBlock({ blockTag: "latest" });
    const pending = await serverClient.getBlock({ blockTag: "pending" }).catch(() => null);
    const now = pending?.timestamp ?? head.timestamp;
    if (nextBlock <= head.number) {
      const end = nextBlock + BLOCKS_PER_PASS - 1n;
      const toBlock = end < head.number ? end : head.number;
      const logs = await getLogsChunked(serverClient, {
        address: ioniq().factory, event: created, fromBlock: nextBlock, toBlock,
      });
      for (const log of logs) {
        const account = log.args.account;
        if (account && !nextId.has(account)) {
          accounts.push(account);
          nextId.set(account, 0n);
        }
      }
      nextBlock = toBlock + 1n;
    }

    const wallet = walletFor(relayer);
    const visits = Math.min(accounts.length, ACCOUNTS_PER_PASS);
    for (let i = 0; i < visits && due < MAX_SUBMISSIONS && !overDailyLimit(); i++) {
      const address = accounts[accountIndex];
      accountIndex = (accountIndex + 1) % accounts.length;
      const contract = { address, abi: ioniqAccountAbi } as const;
      try {
        const count = await serverClient.readContract({ ...contract, functionName: "scheduleCount" });
        for (let j = 0n; j < count && j < IDS_PER_ACCOUNT && due < MAX_SUBMISSIONS && !overDailyLimit(); j++) {
          const id = nextId.get(address)! % count;
          nextId.set(address, (id + 1n) % count);
          checked++;
          try {
            const schedule = await serverClient.readContract({ ...contract, functionName: "getSchedule", args: [id] });
            if (!schedule.runsLeft || schedule.nextRun > now) continue;
            due++;
            const call = { ...contract, functionName: "runSchedule", args: [id], account: relayer } as const;
            await serverClient.simulateContract({ ...call, blockTag: pending ? "pending" : "latest" });
            const hash = await wallet.writeContract({ ...call, type: "legacy" });
            countTx();
            submitted.push({ account: address, id: id.toString(), hash });
          } catch {
            failed++;
          }
        }
      } catch {
        failed++;
      }
    }
    return Response.json({ indexedThrough: String(nextBlock - 1n), accounts: accounts.length, checked, due, submitted, failed, dailyLimitReached: overDailyLimit() });
  } catch {
    return Response.json({ error: "Schedule discovery unavailable", checked, submitted, failed }, { status: 503 });
  } finally {
    running = false;
  }
}

export const GET = run;
export const POST = run;
