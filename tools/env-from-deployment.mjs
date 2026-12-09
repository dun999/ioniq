#!/usr/bin/env node
// Prints the web app's NEXT_PUBLIC_* settings for a deployment written by Deploy.s.sol.
// Usage: node tools/env-from-deployment.mjs 440050   (fork) | 44005 (Aevum testnet)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const chainId = process.argv[2] ?? "44005";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = JSON.parse(readFileSync(join(root, "contracts/deployments", `${chainId}.json`), "utf8"));
const chain = { 44005: "aevum", 440050: "fork", 31337: "local" }[d.chainId] ?? "aevum";
console.log(
  [
    `NEXT_PUBLIC_CHAIN=${chain}`,
    `NEXT_PUBLIC_TOKEN=${d.token}`,
    `NEXT_PUBLIC_FACTORY=${d.factory}`,
    `NEXT_PUBLIC_NAMES=${d.names}`,
    `NEXT_PUBLIC_INVOICES=${d.invoices}`,
    `NEXT_PUBLIC_GROUPS=${d.groups}`,
    `NEXT_PUBLIC_DEPLOY_BLOCK=${d.deployBlock}`,
  ].join("\n"),
);
