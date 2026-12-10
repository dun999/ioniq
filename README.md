# ioniq

**Stablecoin payments for people new to blockchain.**

With ioniq, you can pay an `@username`, split a bill, or send an invoice from your browser. You use a passkey to approve payments. Your device can ask for Face ID or a fingerprint. The app submits the payment to QDay Aevum and pays the network fee for you.

We built ioniq for the Aevum Builder Challenge. The demo uses tUSD8 test tokens on the QDay Aevum testnet.

[Follow the demo](#follow-the-demo) · [See the testnet transactions](#testnet-results) · [Run the app locally](#run-the-app-on-a-local-chain)

## The problem

A friend wants to pay their share of dinner. They know who to pay and how much they owe. Some blockchain apps require a separate wallet. The user must save a recovery phrase, select a network, and enter a wallet address. They can also need a second token for the transaction fee.

Each extra choice adds work to a simple payment. It can also make the result hard to check. The sender wants to know if the payment arrived. The person who paid for dinner wants to know whose share is still due.

ioniq puts the recipient, amount, and payment status first. A username identifies the recipient. A passkey confirms the payment. **Activity** shows the result.

## Who it is for

The primary user has used a payment app before and is new to blockchain payments. They want to send money, ask for a payment, or check that a payment arrived.

| User | Task |
| --- | --- |
| Friends, students, and housemates | Pay a friend by username or check who has paid their share of a bill. |
| Freelancers and small sellers | Send an invoice link or QR code and check the payment status. |
| Group organizers | Collect contributions for a shared expense and show progress toward the goal. |

## Follow the demo

The recorded test uses two accounts, Ana and Leo. They start with 0.75 tUSD8 each. The test uses Chrome's virtual authenticator for the passkey confirmations.

To run this demo, [start the app locally](#run-the-app-on-a-local-chain) with the demo faucet. Set `OPENROUTER_API_KEY` on the server to use the assistant. Use the usernames that you register in the steps below.

1. Create two accounts with passkeys and different usernames.
2. From Ana's account, send 0.30 tUSD8 to Leo by username.
3. Check **Activity** in each account.
4. From Leo's account, create a request for 0.25 tUSD8.
5. Open the request link as Ana.
6. Pay the request with Ana's passkey.
7. In Ana's account, enable **Assistant limits** with a passkey.
8. Ask the assistant to send 0.10 tUSD8 to Leo.
9. Review the proposed payment.
10. Confirm the payment.

The recorded test also covers an invoice, a bill split, and two scheduled payments. [Complete test run](docs/testnet-e2e.json)

## Testnet results

The end-to-end run on QDay Aevum chain `44005` recorded 18 successful transactions. The final balances matched the expected balances of 0.35 tUSD8 for Ana and 1.15 tUSD8 for Leo. [Test run data](docs/testnet-e2e.json)

| What the test shows | Transaction |
| --- | --- |
| Ana sends 0.30 tUSD8 to Leo by username. | [Direct payment](https://explorer-test.qday.info/tx/0x3ceb47d4aeaca264b18c3de7d0d2ea632a5b433b3d36df9c1d580ad2bf601187) |
| Ana pays Leo through a shared request link. | [Request payment](https://explorer-test.qday.info/tx/0xd23e96068746d7287448f2451df5ec373dc73e9e69d01491786a470ad31854a7) |
| Ana confirms an assistant payment within her spending limits. | [Session key payment](https://explorer-test.qday.info/tx/0x22d43b6d8993b1a6da777a7f363372c405773f3243884ca139f3d1fed20a208a) |
| Leo pays his share of a bill. | [Split payment](https://explorer-test.qday.info/tx/0xe6c000d2b2018ff8ae34e8cc24506f085f6799264f93b2bf4a16930c1575b592) |
| Leo pays an invoice. | [Invoice payment](https://explorer-test.qday.info/tx/0xb69112e719311622e42c24cde34c260f903555e8ac224eaca0d98bf6ceb9692d) |
| The scheduled job makes the second payment when it is due. | [Recurring payment](https://explorer-test.qday.info/tx/0x3e9b99e8757dd2e43fdbb0eb4c93632edda8cf749e9e9460ee979341d7a90248) |

## Functions

| Function | Description |
| --- | --- |
| Payments | You can send tUSD8 to an `@username`. |
| Requests and invoices | You can share a payment link or a QR code. Invoice PDFs show the payment status. |
| Groups | You can split a bill or collect funds in a shared pot. |
| Recurring payments | You can set the amount, interval, and number of payments. A scheduled job can submit payments when they are due. |
| AI assistant | You can describe a payment, request, or bill split in your own words. The assistant proposes an action for you to confirm. |

## How a payment works

```mermaid
flowchart LR
    User[User] -->|Selects a recipient and amount| App[ioniq web app]
    App -->|Gets approval| Key[Passkey or device session key]
    Key -->|Signs the transaction data| App
    App -->|Sends the signed request| Relay[Relayer]
    Relay -->|Submits the transaction and pays the fee| Chain[ioniq account on QDay Aevum]
    Chain -->|Verifies approval and transfers tUSD8| Recipient[Recipient account]
```

The username registry links each `@username` to an ioniq account. Each signature applies to one account, one network, and the specified transaction data. It has an expiration time. The account contract accepts each approval only once. The relayer pays the network fee in tQDAY.

### Assistant spending limits

The assistant can turn a request such as “Send Leo 0.10 for coffee” into a payment card. The card shows the recipient and amount. The user confirms the payment.

A user can authorize a device session key with a passkey. The account contract checks the amount per payment, the daily total, and the expiration time. The app asks for a passkey if a payment exceeds the session limits. The user can turn off assistant spending for all devices in **Assistant limits**.

### What runs on Aevum

The account factory and username registry run on Aevum. The invoice and group contracts record who has paid. The account contract stores each recurring schedule and checks when a payment is due. The app uses Aevum transaction records to display payment history and proof links. [System design](ARCHITECTURE.md)

## Run the app on a local chain

Use Node.js 22 or later, pnpm 10.8.1, Git, Make, and Foundry. Use a browser that supports WebAuthn passkeys.

1. Clone the repository.

   ```sh
   git clone https://github.com/dun999/ioniq.git
   ```

2. Open the repository directory.

   ```sh
   cd ioniq
   ```

3. Install the dependencies.

   ```sh
   make install
   ```

4. Start Anvil in the first terminal.

   ```sh
   make anvil
   ```

5. In a second terminal, deploy the contracts from the repository directory.

   ```sh
   make deploy-local
   ```

   The script creates a mock tUSD8 token. The first Anvil account receives 1,000 mock tUSD8.

6. Write the public deployment settings to `web/.env.local`.

   ```sh
   node tools/env-from-deployment.mjs 31337 > web/.env.local
   ```

   This command replaces the contents of `web/.env.local`.

7. In `web/.env.local`, set `RELAYER_PRIVATE_KEY` to the first private key that Anvil displays.
8. Set `FAUCET_PRIVATE_KEY` to the same local key.
9. Start the web app.

   ```sh
   make dev
   ```

10. Open <http://localhost:3000>.

### Make a test payment

1. Select **Get started**.
2. Enter a username.
3. Follow the prompts to create a passkey and register the username.
4. In a different browser profile, create a second account.
5. In the first account, select **Send**.
6. Select the second account by its `@username`.
7. Enter an amount within the balance.
8. Select **Review**.
9. Select **Pay**.
10. Confirm the payment with your passkey.
11. Select **Done**.
12. Make sure that the payment shows in **Activity**.

The local faucet gives each new account 1 mock tUSD8 by default. To use a software passkey on the local chain, set `NEXT_PUBLIC_DEV_AUTHENTICATOR=1` in `web/.env.local` before you start the app.

### Use an Aevum fork

A fork copies the state of the Aevum testnet. It uses the testnet tUSD8 contract and a different chain ID.

1. In the first terminal, run `make fork` instead of `make anvil`.
2. In the second terminal, run `make deploy-fork` instead of `make deploy-local`.
3. Use `440050` in the command that writes `web/.env.local`.
4. Set the local relayer and faucet keys as in the local procedure.
5. Replace `0xYourAddress` with the address of the faucet account in this command.
6. Run the command to give the faucet account tUSD8 on the fork.

   ```sh
   make deal TO=0xYourAddress
   ```

7. Start the web app with `make dev`.

## Use the Aevum testnet

The deployment record gives the public contract addresses and the start block for event searches. [Aevum deployment record](contracts/deployments/44005.json)

| Network | Chain ID | RPC endpoint |
| --- | ---: | --- |
| Aevum testnet | `44005` | `https://rpc-test.qday.info` |
| Local Aevum fork | `440050` | `http://127.0.0.1:8555` |
| Local Anvil | `31337` | `http://127.0.0.1:8545` |

1. To use the recorded deployment, write its public settings to `web/.env.local`.

   ```sh
   node tools/env-from-deployment.mjs 44005 > web/.env.local
   ```

2. Set `RELAYER_PRIVATE_KEY` to the private key of a testnet wallet with tQDAY.
3. Add the settings for the functions that you will use. [Environment variable reference](web/.env.example)
4. Run `make dev` for local development.

For a hosted deployment, set the public variables on the host before you run `pnpm build`. Keep the complete pnpm workspace on the host. Use HTTPS for passkeys on the hosted app.

To deploy a new set of contracts, import a testnet deployer key into the Foundry keystore.

```sh
cast wallet import aevum-deployer --interactive
```

Add tQDAY to the deployer wallet. [QDay testnet faucet](https://faucet.qday.info/en)

Deploy the contracts with this command.

```sh
make deploy-aevum ACCOUNT=aevum-deployer
```

Use the new deployment record to regenerate the public settings. Keep private keys and API keys in server settings or in the ignored `web/.env.local` file.

## Run the checks

Run these commands from the repository directory.

| Command | Check |
| --- | --- |
| `pnpm install --frozen-lockfile` | Makes sure that the lockfile agrees with the dependency settings. |
| `make build` | Compiles the contracts and checks the bytecode for Shanghai EVM compatibility. |
| `make test` | Runs the contract unit tests. |
| `make test-fork` | Runs the contract tests with the testnet tUSD8 token. This command uses the Aevum RPC endpoint. |
| `pnpm -r typecheck` | Checks the TypeScript types. |
| `pnpm build` | Builds the web app for deployment. |

## Source files

| Path | Contents |
| --- | --- |
| [`contracts/src/`](contracts/src/) | Smart accounts, account factory, username registry, invoices, and groups. |
| [`contracts/test/`](contracts/test/) | Foundry unit tests and Aevum fork tests. |
| [`web/src/app/`](web/src/app/) | Next.js pages and API routes for the relayer, assistant, and other services. |
| [`packages/aevum/`](packages/aevum/) | Shared network settings and functions that read blockchain events. |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | System design and transaction flow. |

## License

ioniq uses code from the MIT-licensed Aevum Starter Kit by PQA Labs. [Starter Kit source](https://github.com/qday-io/aevum-starter-kit)

[MIT license](LICENSE) · [Third-party notices](NOTICE.md)
