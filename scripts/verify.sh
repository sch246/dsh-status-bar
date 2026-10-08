#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
git rev-parse --is-inside-work-tree >/dev/null
node scripts/build.mjs
git diff --exit-code -- lib/ ':!lib/*.map'
