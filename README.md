# ioniq

ioniq is a web app for tUSD8 payments on the QDay Aevum testnet. tUSD8 is a test token. Each user controls an ioniq account with a passkey. The relayer submits signed transactions and pays the network fees in tQDAY.

## Functions

| Function | Description |
| --- | --- |
| Payments | You can send tUSD8 to an `@username`. |
| Requests and invoices | You can share a payment link or a QR code. Invoice PDFs show the payment status. |
| Groups | You can split a bill or collect funds in a shared pot. |
| Recurring payments | You can set the amount, interval, and number of payments. A scheduled job can submit payments when they are due. |
| AI assistant | The assistant proposes actions for you to confirm. The account contract enforces the limits and expiration time of each session key. You can revoke session keys. |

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

### Recorded testnet transactions

- [Payment to a username](https://explorer-test.qday.info/tx/0x3ceb47d4aeaca264b18c3de7d0d2ea632a5b433b3d36df9c1d580ad2bf601187)
- [Payment with an assistant session key](https://explorer-test.qday.info/tx/0x22d43b6d8993b1a6da777a7f363372c405773f3243884ca139f3d1fed20a208a)
- [Invoice payment](https://explorer-test.qday.info/tx/0xb69112e719311622e42c24cde34c260f903555e8ac224eaca0d98bf6ceb9692d)
- [Complete test run](docs/testnet-e2e.json)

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
