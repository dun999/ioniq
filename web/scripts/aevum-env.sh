#!/usr/bin/env bash
# Exports the web app's settings for the Aevum testnet deployment (contracts/deployments/44005.json),
# overriding web/.env.local (which points at the local fork). Usage, from web/:
#   source scripts/aevum-env.sh && pnpm exec next build && pnpm exec next start -p 3100
# Server keys come from ~/.ioniq/testnet.env (never committed): RELAYER_PRIVATE_KEY pays gas and, as the
# faucet, hands each new account FAUCET_AMOUNT tUSD8 of demo money.
set -a
eval "$(node ../tools/env-from-deployment.mjs 44005)"
NEXT_PUBLIC_DEV_AUTHENTICATOR=0
FAUCET_AMOUNT=${FAUCET_AMOUNT:-1}
set +a
if [ -f "$HOME/.ioniq/testnet.env" ]; then
  # shellcheck disable=SC1091
  source "$HOME/.ioniq/testnet.env"
  export RELAYER_PRIVATE_KEY FAUCET_PRIVATE_KEY="$RELAYER_PRIVATE_KEY"
fi
