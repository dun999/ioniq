import { BaseError, ContractFunctionRevertedError } from "viem";

/** Contract error names -> one plain sentence. Shared by the relayer (server) and the app. */
const MESSAGES: Record<string, string> = {
  BadSignature: "Face ID check didn't match. Please try again.",
  Expired: "That took a little too long. Please try again.",
  SessionInactive: "Your assistant's spending access is off or has expired. Turn it on again in Me → Assistant.",
  OverPerPaymentLimit: "That's more than your assistant may send at once. Confirm it with Face ID instead.",
  OverDailyLimit: "That would pass your assistant's daily limit. Confirm it with Face ID instead.",
  CallNotAllowed: "Your assistant isn't allowed to do that. Confirm it with Face ID instead.",
  SessionTooLong: "Assistant access can last 30 days at most.",
  InvalidKey: "This device's key isn't valid. Try again.",
  NameTaken: "That username is already taken.",
  InvalidName: "Usernames are 3 to 20 characters: lowercase letters, numbers and _.",
  AlreadyNamed: "You already have a username.",
  NotAnAccount: "Only ioniq accounts can do that.",
  NotOpen: "This request isn't open anymore. It was already paid or cancelled.",
  NotPayer: "This invoice is addressed to someone else.",
  NotMerchant: "Only the person who sent this invoice can change it.",
  InvoiceExists: "That invoice already exists. Try again.",
  InvalidInvoice: "Enter an amount above zero.",
  AlreadyPaid: "You've already paid your share.",
  NotMember: "You're not part of this split.",
  InvalidSplit: "Check the split: every person once, each with an amount.",
  AlreadyExists: "That already exists. Try again.",
  InvalidPot: "Check the goal and the deadline.",
  UnknownPot: "That pot doesn't exist.",
  PotClosed: "This pot is closed.",
  GoalNotReached: "The goal hasn't been reached yet.",
  RefundNotAvailable: "Refunds open only if the deadline passes before the goal is reached.",
  NothingToRefund: "You have nothing to refund in this pot.",
  InvalidSchedule: "Check the recurring payment: amount, person and how often.",
  UnknownSchedule: "That recurring payment doesn't exist.",
  ScheduleInactive: "That recurring payment has ended or was cancelled.",
  ScheduleNotDue: "That recurring payment isn't due yet.",
  ERC20InsufficientBalance: "You don't have enough money for this.",
  ERC20InsufficientAllowance: "Something went wrong preparing the payment. Please try again.",
};

export function messageForError(name: string | undefined): string | undefined {
  return name ? MESSAGES[name] : undefined;
}

/** Any thrown value -> one sentence a person can act on. */
export function explain(error: unknown): string {
  if (error instanceof DOMException || (error instanceof Error && error.name === "NotAllowedError")) {
    return "Face ID was cancelled. Nothing was sent.";
  }
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const known = messageForError(revert.data?.errorName);
      if (known) return known;
      const reason = revert.reason ?? "";
      if (/exceeds balance|insufficient/i.test(reason)) return MESSAGES.ERC20InsufficientBalance!;
      if (reason) return reason;
    }
    if (/insufficient funds/i.test(error.message)) return "ioniq is busy right now. Please try again in a moment.";
    return error.shortMessage;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}
