#!/bin/zsh -f
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -e "$HOME/Library/Application Support/VLS-Sentinel/issuance-once.lock" ]]; then
  echo "Attempt already reserved. No retry."
  exit 1
fi
node -e "new (require('@primuslabs/zktls-core-sdk').PrimusCoreTLS)()" || exit 1
echo "One potentially billable request. Sentinel Backend only. Never enter a wallet key."
read -rs 'token?Primus Sentinel App Secret (hidden): '
echo
print -rn -- "$token" | node once.mjs || { echo "Check the Sentinel key format or the stage above."; exit 1; }
