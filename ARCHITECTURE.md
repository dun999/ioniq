# ioniq — Architecture

ioniq is a mobile-first payment app for people who don't know (or care) what a blockchain is.
You sign in with Face ID, pay friends by **@username**, bill customers with a **printable invoice**,
split bills or chip into a **group pot**, set up **recurring payments**, or just tell the
**AI assistant** "send Rina 20 for dinner". Underneath, every dollar is tUSD8 on QDay's Aevum
testnet, held in a smart-contract wallet the user controls with their passkey.

Status: design agreed 2026-12-09. Target: Aevum Builder Challenge #1 (submissions close
2026-12-11 08:00 UTC).

---

## 1. Decisions

| Area | Decision | Why |
|---|---|---|
| Wallet | **Passkey smart account** we write ourselves (P-256 / WebAuthn owner) | No seed phrase, no browser extension. Spend caps, session keys and revoke live in the contract. |
| Gas | **Our relayer** submits every transaction and pays tQDAY | Users never see gas. Aevum has no supported bundler or paymaster, so we skip ERC-4337 and use a direct relayer. |
| App | **Mobile-first PWA**: Next.js, installable, one URL | Judges open a link on their phone. Passkeys work through the browser. |
| Backend | **Next.js API routes**, same repo, one Vercel deploy | Relayer, AI agent, PDF rendering and keeper in one place. No database: state lives on-chain. |
| Headline | **AI money assistant** | Built and polished first. Best fit for the innovation, agentic and safety judging criteria. |
| Group pay | **Split a bill** and **shared pot** | |
| Invoices | **Merchant invoice + PDF** (pay-QR before, PAID stamp and transaction link after) | |
| Base | Fork of **[qday-io/aevum-starter-kit](https://github.com/qday-io/aevum-starter-kit)** (MIT) | Keep `packages/aevum` (chain config, chunked logs), the Shanghai checks and the relayer rails. Drop RainbowKit/wagmi: ioniq has no browser wallet. Credit the kit in the README. |

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Phone["📱 PWA (Next.js, React)"]
    UI[Screens: Home · Send · Request · Invoices · Groups · Recurring · Assistant · Limits]
    PK[Passkey<br/>Face ID / fingerprint]
    SK[Session key<br/>WebCrypto P-256, non-extractable<br/>IndexedDB]
  end

  subgraph Server["☁️ Next.js API routes (Vercel)"]
    RELAY["/api/relay<br/>simulate + submit, rate-limited"]
    AGENT["/api/agent<br/>LLM tool calling, proposes actions only"]
    PDF["/api/invoices/[id]/pdf"]
    CRON["/api/cron/schedules<br/>keeper"]
  end

  subgraph Aevum["⛓️ QDay Aevum testnet (44005)"]
    FAC[IoniqFactory]
    ACC[IoniqAccount<br/>one clone per user]
    NAMES[IoniqNames]
    INV[IoniqInvoices]
    GRP[IoniqGroups]
    USD[(tUSD8)]
  end

  LLM[(OpenRouter<br/>qwen/qwen4-35b-a3b)]

  UI -->|sign with| PK
  UI -->|sign with| SK
  UI -->|signed call| RELAY
  UI -->|chat| AGENT
  AGENT --> LLM
  AGENT -->|read-only RPC| Aevum
  RELAY -->|legacy tx, pays gas| FAC & ACC
  CRON -->|runSchedule| ACC
  PDF -->|read| INV
  ACC --> USD
  ACC --> NAMES & INV & GRP
  INV & GRP --> USD
```

**Trust boundaries**

- The **passkey** has full control. Only the user's device holds it, and the OS syncs it (iCloud Keychain / Google Password Manager).
- The **session key** lives on the device and can only spend within on-chain caps until it expires. Revoking it takes one tap.
- The **server holds no spending power.** The relayer key only pays gas. The AI agent proposes actions and never signs.
- If the server is compromised, the worst case is a stalled relayer. User funds are safe.

---

## 3. Smart contracts (Foundry, Solidity 0.8.24, `evm_version = "shanghai"`)

### `IoniqAccount` (EIP-1167 clone per user)

The owner is a P-256 public key `(qx, qy)` from the user's passkey.

| Function | Who | What |
|---|---|---|
| `executeWithPasskey(Call[] calls, uint256 deadline, WebAuthnAuth auth)` | anyone (relayer) | Full power. The WebAuthn challenge = `keccak256(chainId, account, nonce, deadline, calls)`. Batched, so approve + pay is one Face ID. |
| `executeWithSession(bytes32 keyId, Call[] calls, uint256 deadline, bytes32 r, bytes32 s)` | anyone (relayer) | Restricted. Raw P-256 signature by a session key (low-s normalized on the client). The policy is checked per call; see below. |
| `grantSession(keyId, qx, qy, perTxCap, dailyCap, expiresAt)` | self only (via passkey) | Adds a device session key for the AI assistant. |
| `revokeSession(keyId)`, `revokeAllSessions()` | self only | Instant kill switch. |
| `addSchedule(payee, amount, interval, startAt, maxRuns)`, `cancelSchedule(id)` | self only | Recurring payments. |
| `runSchedule(id)` | **anyone** | Pays when due. The contract enforces amount, interval and run count, so the keeper can't overpay. |

**Session policy** (enforced on-chain, regardless of what the AI or the client says):

- Allowed targets: the account's own `transferWithMemo` (a payment with a note), tUSD8, `IoniqInvoices` and `IoniqGroups` only. Names, sessions and schedules always need the passkey.
- On tUSD8: only `transfer(to, amt)`, or `approve(spender ∈ {Invoices, Groups}, amt)`. `amt` counts toward the caps.
- Cap checks: `amt ≤ perTxCap`, `spentToday + amt ≤ dailyCap`, `block.timestamp < expiresAt`.
- Everything else reverts. Granting or revoking sessions, adding schedules, and anything over the caps needs the passkey.

**Signature verification:** OZ `P256.verify`. Aevum has no RIP-7212 precompile (checked 2026-12-09), so it uses the Solidity fallback at about 300k gas. That's fine at about 1 gwei. WebAuthn checks: challenge match, `type == "webauthn.get"`, the UP/UV flags, and `sha256(authenticatorData ‖ sha256(clientDataJSON))`. OZ's own `WebAuthn.sol` (5.4+) slices bytes with `MCOPY`, which Aevum lacks, so `src/lib/WebAuthnLib.sol` sits on top of OZ 5.1's `P256`. Instead of parsing `clientDataJSON`, it rebuilds it: browsers always start it with `{"type":"webauthn.get","challenge":"<base64url>"`, so the client sends only the part after the challenge. Allowances to Invoices and Groups are cleared before and after every session batch, so a session can only spend what it approved, and paid for in caps, inside that batch. Measured in tests: about 319k gas for a passkey payment and 304k for a session payment.

### `IoniqFactory`

- `createAccount(qx, qy) → account`: CREATE2 clone, salt `keccak256(qx, qy)`. Idempotent.
- `getAddress(qx, qy)` gives the counterfactual address. A returning user on a new device signs any challenge with their passkey. The app recovers the two candidate public keys from the signature, and `isAccount(getAddress(…))` says which one is theirs. No credential registry, so there's nothing to squat and no database.
- `isAccount(addr)` is used by Names and the relayer allowlist.

### `IoniqNames`

- `register(string name)`, called by the account itself (via passkey). Lowercase `a-z0-9_`, 3–20 characters, one name per account.
- `resolve(name) → account`, `nameOf(account) → name`.

### `IoniqInvoices` (covers merchant invoices, QR/link payment requests and the "request money" flow)

- `create(bytes32 salt, uint128 amount, uint64 dueAt, address payer /*0 = anyone*/, string meta) → id`. `msg.sender` is the merchant account. `id = keccak256(merchant, salt)`, with a random salt, so ids can't be guessed or claimed by anyone else first. `meta` is JSON (title, line items, merchant name, notes), stored in the event, so there's no database.
- `pay(bytes32 id)`: `transferFrom(payer → merchant)` for the **exact** amount, once, payer-restricted when set. This fixes the starter kit's "anyone can pay any order with any amount" issue.
- `cancel(bytes32 id)`, merchant only.
- Events: `InvoiceCreated`, `InvoicePaid(id, payer, amount)`, `InvoiceCancelled`.

### `IoniqGroups`

- **Split a bill:** `createSplit(salt, payee, members[], shares[], memo) → id`. Each member calls `payShare(id)`, which sends their share to the payee. The state tracks who has paid.
- **Shared pot:** `createPot(salt, beneficiary, goal, deadline, memo) → id`. `contribute(id, amt)` is held in escrow by the contract. `release(id)` sends the funds once `raised ≥ goal`. After the deadline without a release, each contributor can call `refund(id)`.

### Tests

- Unit tests per contract: passkey auth, every session-policy branch (cap, daily reset, expiry, revoke, disallowed target or selector), schedule timing, invoice exact amounts and double-pay, split and pot lifecycles.
- Fork tests against the real tUSD8 (`make fork`).
- `tools/check-shanghai.mjs` stays in the build.

---

## 4. Key flows

### Onboarding (two Face ID prompts, about 20 seconds)

1. "Create my ioniq": `navigator.credentials.create()` makes the passkey (Face ID #1). The client extracts `(qx, qy)` and the credential ID.
2. `/api/relay` → `factory.createAccount(qx, qy)`.
3. Choose @username: `executeWithPasskey([names.register("rina")])` (Face ID #2).
4. Demo only: `/api/faucet` drips a small tUSD8 balance so new users can try it right away.

### Send to @username

1. Resolve `@rina` → account. Show "$12.00 to Rina".
2. Face ID → `executeWithPasskey([tUSD8.transfer(rinaAcct, 12e6)])` → relayer.
3. A success screen shows a **"Proof of payment"** link to the explorer.

### AI assistant (headline)

```mermaid
sequenceDiagram
  actor U as User
  participant App as PWA
  participant Ag as /api/agent
  participant C as Qwen 4 (OpenRouter)
  participant R as /api/relay
  participant A as IoniqAccount
  U->>App: "send Rina 20 for dinner and split the taxi with Ana and Ben"
  App->>Ag: message + account address
  Ag->>C: tools: resolve_user, get_balance, get_activity, propose_*
  C-->>Ag: propose_payment(@rina, 20, "dinner"), propose_split(...)
  Ag-->>App: plain-language reply + action cards
  U->>App: tap "Confirm" (within cap, no Face ID)
  App->>App: sign with device session key
  App->>R: executeWithSession(calls, sig)
  R->>A: tx (relayer pays gas)
  A->>A: check policy: target, selector, perTx, daily, expiry
  A-->>App: Paid ✓ + proof link
```

- Tools only **read** the chain or **propose** structured actions. The model never sees or holds a key.
- Within the session caps, the user confirms with one tap. Over the caps, or for actions that grant power (new schedule, raising limits), they confirm with Face ID.
- **Prompt-injection guard:** memos, invoice text and usernames are passed to the model as data. Even a fully hijacked model can't move more than the on-chain caps, before expiry, from a device the user is holding.
- The Limits screen shows the active session, how much is left today, its expiry, and **"Turn off assistant spending"**, which is `revokeAllSessions`.
- Model: **`qwen/qwen4-35b-a3b` via OpenRouter** (OpenAI-compatible `chat/completions` with `tools`). Set by `OPENROUTER_MODEL`, so it can be swapped without code changes. The `:tee` variant runs in a trusted execution environment, an option if we want to pitch chat privacy.

### Invoice + PDF

1. The merchant fills in line items → `invoices.create(id, total, due, 0, metaJSON)`. They get a link `/pay/{id}` and a QR code.
2. `/api/invoices/{id}/pdf` renders server-side with `@react-pdf/renderer`. It reads the chain every time, so the PDF always shows the current status: **pay-QR** while unpaid, a **PAID stamp + date + proof link** once paid.
3. The customer opens the link (or scans the code) → signs up if new → Face ID → `[tUSD8.approve(Invoices, total), invoices.pay(id)]` in one batch.

### Group: split and pot

- **Split:** pick friends by @username, equal or custom shares → `createSplit`. Each friend gets a link and pays their share with one Face ID. The organizer sees each share as paid or unpaid.
- **Pot:** set a goal and deadline → `createPot`. Friends contribute → the progress bar fills → `release` when funded, otherwise refunds open after the deadline.

### Recurring

- The user creates it with Face ID (payee, amount, every N days or minutes for the demo, number of runs) → `addSchedule`.
- The keeper `/api/cron/schedules` finds due schedules from events and calls `runSchedule(id)`. The app also triggers due runs when it opens.
- Vercel Hobby only runs cron once a day, so the demo uses an external 5-minute trigger (GitHub Actions or cron-job.org) plus the open-app trigger.

---

## 5. Plain-language UX rules

| On-chain thing | What the user sees |
|---|---|
| tUSD8 balance | "$42.50" |
| Account address | Hidden. "Your ioniq ID" under *Advanced*. |
| Transaction hash | "Proof of payment" → explorer link |
| Gas / tQDAY | Never shown |
| Session key + caps | "Assistant can spend up to $20 per payment, $50 per day, until tomorrow 9 pm" |
| Revert reasons | Mapped to sentences ("This invoice was already paid", "That's over your assistant's daily limit — confirm with Face ID") |
| Pending tx | "Sending…" → "Sent ✓" (poll the receipt over HTTPS, retry with backoff) |

---

## 6. Backend routes

| Route | Purpose | Guard rails |
|---|---|---|
| `POST /api/relay` | Submit `createAccount`, `executeWithPasskey`, `executeWithSession` | Targets are only the factory or `factory.isAccount(to)`. Simulates before sending. Per-account and per-IP rate limits. Legacy transactions. Refuses anvil keys on Aevum (from the kit). |
| `POST /api/agent` | LLM tool-calling loop (OpenRouter) | Read-only tools plus `propose_*`. No keys. Per-account rate limit. |
| `GET /api/invoices/[id]/pdf` | Invoice PDF | Read-only |
| `GET /api/cron/schedules` | Keeper | Bearer `CRON_SECRET`. Only calls `runSchedule`. |
| `POST /api/faucet` | Demo drip of tUSD8 to new accounts | Once per account, small amount, capped treasury |

No database. Activity is read from logs with `getLogsChunked` (1,000-block limit) starting from the deploy block. The client caches it in IndexedDB.

---

## 7. Aevum constraints we design around

- **Shanghai EVM:** no `TSTORE`/`MCOPY`. Don't use OZ `*Transient`. Run anvil with `--hardfork shanghai`.
- **`eth_getLogs` ≤ 1,000 blocks:** chunk the requests and store the deploy block.
- **No WebSocket RPC:** poll over HTTPS.
- **No P-256 precompile:** use the Solidity verifier fallback, about 300–320k gas per passkey or session transaction.
- **Explorer verification is down:** publish addresses plus the exact commit link in the README.
- **Faucet gives 5 tUSD8 per Discord account:** keep demo amounts small ($0.50–$5) and pool the team's faucet drips into the demo treasury.

---

## 8. Repo layout (planned)

```
contracts/
  src/IoniqAccount.sol  IoniqFactory.sol  IoniqNames.sol  IoniqInvoices.sol  IoniqGroups.sol
  src/lib/WebAuthnLib.sol         (Shanghai-safe WebAuthn check on OZ 5.1 P256)
  test/…  test/fork/…  script/Deploy.s.sol
packages/aevum/                   kept from the starter kit (+ ioniq ABIs and addresses)
web/
  src/app/(onboarding) home send request pay/[id] invoices groups recurring assistant limits
  src/app/api/relay agent invoices/[id]/pdf cron/schedules faucet
  src/lib/passkey.ts  sessionKey.ts  account.ts  agent/tools.ts
  public/manifest.webmanifest  sw.js
```

### Environment variables

| Var | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_CHAIN` | web | `fork` locally, `aevum` online |
| `NEXT_PUBLIC_FACTORY` / `_NAMES` / `_INVOICES` / `_GROUPS` | web | From `Deploy.s.sol` |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | web | Start of log scans |
| `RELAYER_PRIVATE_KEY` | server, Sensitive | Fresh wallet with a little tQDAY only |
| `FAUCET_PRIVATE_KEY` | server, Sensitive | Holds the demo tUSD8 treasury |
| `OPENROUTER_API_KEY` | server, Sensitive | AI assistant |
| `OPENROUTER_MODEL` | server | Default `qwen/qwen4-35b-a3b` |
| `CRON_SECRET` | server | Keeper auth |
| `TRUSTED_IP_HEADER` | server | `x-vercel-forwarded-for` |

---

## 9. Build plan (≈ 44 h to the deadline)

| When (UTC+7) | Block | Done when |
|---|---|---|
| Dec 9, now → night | Contracts + tests: Account (passkey, sessions, schedules), Factory, Names, Invoices, Groups. Deploy to `make fork`. | `forge test` and fork tests pass |
| Dec 9 night → Dec 10 AM | PWA shell: passkey onboarding, username, home balance, send, activity, relayer | Send $1 by @username on the fork, one Face ID |
| Dec 10 AM → PM | **AI assistant** + session keys + Limits/revoke screen | "Send Rina 2 for coffee" works end to end within caps; over cap asks for Face ID |
| Dec 10 PM → night | Requests/QR + invoices + PDF, split + pot, recurring + keeper | Each flow has a tx hash on the fork |
| Dec 11, 00:00 → 10:00 | Deploy contracts to Aevum, Vercel deploy, README (diagrams, addresses, tx hashes), demo video | Live URL works on a phone |
| Dec 11, 10:00 → 15:00 | Buffer + submit on DoraHacks | Submitted before 15:00 UTC+7 |

If time runs short, cut in this order: recurring keeper automation (keep manual "run now"), then pot refunds UI, then invoice PDF styling.

---

## 10. Roadmap (for the pitch, not this build)

- Post-quantum signers via QDay's PQC SDK, as an additional account owner type.
- ERC-8004 identity for the ioniq agent.
- Fiat on/off-ramp partners; merchant API and checkout widget (ioniq as a PSP).
- Social recovery (guardian passkeys), multi-device management.
