import { bytesToHex, encodeAbiParameters, encodeFunctionData, keccak256, type Address, type Hex } from "viem";
import { ioniqGroupsAbi } from "./abis";
import { ioniq } from "./config";
import { shortAddress } from "./format";
import type { Call } from "./ioniq";

export const MAX_MEMBERS = 20;
export interface Person { account: Address; name: string | null }
export const label = (person: Person) => person.name ? `@${person.name}` : shortAddress(person.account);
export const sameAccount = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();

export interface GroupItem {
  kind: "split" | "pot";
  id: Hex;
  memo: string;
  total: string;
  paid: string;
  status: string;
}

export interface SplitDetail {
  id: Hex;
  memo: string;
  payee: Person;
  total: string;
  paid: string;
  paidCount: number;
  members: (Person & { amount: string; paid: boolean })[];
}

export interface PotDetail {
  id: Hex;
  memo: string;
  beneficiary: Person;
  goal: string;
  raised: string;
  deadline: number;
  asOf: number;
  released: boolean;
  contributors: (Person & { amount: string; refunded: boolean })[];
}

export function newGroup(kind: "split" | "pot", account: Address) {
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const id = keccak256(encodeAbiParameters(
    [{ type: "string" }, { type: "address" }, { type: "bytes32" }],
    [`ioniq.${kind}`, account, salt],
  ));
  return { salt, id };
}

export function groupCall(data: Hex): Call {
  return { target: ioniq().groups, value: 0n, data };
}
export const groupAbi = ioniqGroupsAbi;

export function actionCall(action: "payShare" | "release" | "refund", id: Hex) {
  return groupCall(encodeFunctionData({ abi: groupAbi, functionName: action, args: [id] }));
}
