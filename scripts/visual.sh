#!/usr/bin/env bash
# Visual checks: `pnpm visual` compares, `pnpm visual:update` writes new
# baselines. Extra arguments go to `playwright test` (for example a file
# name filter or --project=webkit).
#
# The browsers run in the official Playwright image of exactly the
# installed Playwright version, always as linux/amd64, so a Mac and CI
# render the same pixels. The tests and the servers run here; the browsers
# reach them through Playwright's tunnel (playwright.visual.config.ts).
# Needs Docker, a build (`pnpm build`) and a migrated database.
set -euo pipefail
cd "$(dirname "$0")/.."

installed=$(node -p 'require("@playwright/test/package.json").version')
pinned=$(node -p 'require("./package.json").devDependencies["@playwright/test"]')
if [[ "$installed" != "$pinned" ]]; then
  echo "visual: package.json pins @playwright/test $pinned but $installed is installed. Run pnpm install." >&2
  exit 1
fi
image="mcr.microsoft.com/playwright:v$installed-noble"

if [[ ! -f apps/server/dist/index.js || ! -f apps/web/.next/BUILD_ID ]]; then
  echo "visual: no build found. Run pnpm build first." >&2
  exit 1
fi

# Own ports, so the checks never reuse a dev server or meet an e2e run.
export NETRICS_E2E_WEB_PORT="${NETRICS_E2E_WEB_PORT:-3210}"
export NETRICS_E2E_API_PORT="${NETRICS_E2E_API_PORT:-3211}"
port="${NETRICS_VISUAL_PORT:-3290}"
name="netrics-visual-$$"

docker run --detach --rm --init --ipc=host --platform linux/amd64 \
  --name "$name" --user pwuser --workdir /home/pwuser \
  --publish "127.0.0.1:$port:$port" \
  "$image" \
  npx -y "playwright-core@$installed" run-server --port "$port" --host 0.0.0.0 \
  >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT

for _ in $(seq 1 120); do
  if docker logs "$name" 2>&1 | grep -q "Listening on"; then break; fi
  if ! docker container inspect "$name" >/dev/null 2>&1; then
    echo "visual: the Playwright container stopped before it was ready." >&2
    exit 1
  fi
  sleep 1
done

export NETRICS_VISUAL_WS_ENDPOINT="ws://127.0.0.1:$port/"
pnpm exec playwright test --config playwright.visual.config.ts "$@"
