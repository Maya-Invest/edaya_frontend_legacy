#!/usr/bin/env bash
set -euo pipefail
root=${1:-.ci/edaya_backend_rust}
origin=$(git -C "$root" remote get-url origin)
test "${origin%.git}" = https://github.com/Maya-Invest/edaya_backend
test "$(git -C "$root" rev-parse HEAD)" = "$CI_BACKEND_SHA"
if [[ "$RELEASE_MODE" == true ]]; then
  pin=tooling/repo/ops/release-backend.json
  test "$(jq -r .repository "$pin")" = Maya-Invest/edaya_backend
  test "$(jq -r .commit "$pin")" = "$CI_BACKEND_SHA"
  test "$(jq -r .schemaFingerprint "$pin")" = "$(shasum -a 256 "$root/contracts/openapi.json" | cut -d' ' -f1)"
fi
