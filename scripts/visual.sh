#!/usr/bin/env bash
# Visual checks: `pnpm visual` compares, `pnpm visual:update` writes new
# baselines. Extra arguments go to `playwright test` (for example a file
# name filter or --project=webkit).
#
# The `admin` suite runs on a stack of its own (mail and terms,
# playwright.visual.config.ts): a first filter argument `admin` (or one
# starting with it, as `admin.visual`) runs it
# (NETRICS_VISUAL_SUITE=admin). With NETRICS_VISUAL_SUITE unset and no
# filter, the default stack's specs run, then the `admin` suite's, and the
# run fails if either does. Another filter runs the default stack only.
#
# The browsers run in the official Playwright image of exactly the
# installed Playwright version, pinned by digest, always as linux/amd64,
# so a Mac and CI render the same pixels. The image runs the installed
# playwright-core (mounted read-only), so a run needs only the lockfile and
# the image. The tests and the servers run here; the browsers reach them
# through Playwright's tunnel (playwright.visual.config.ts).
# Needs Docker, a build (`pnpm build`) and a migrated database.
set -euo pipefail
cd "$(dirname "$0")/.."

# The image for this Playwright version, linux/amd64. On an upgrade, see
# "Visual checks" in CLAUDE.md for the new digest.
image_version="1.65.1"
image_digest="sha256:766137e2d9caad4744187e53cdc89320ba6f2eb57cff097374020944b44dd0a9"

installed=$(node -p 'require("@playwright/test/package.json").version')
pinned=$(node -p 'require("./package.json").devDependencies["@playwright/test"]')
if [[ "$installed" != "$pinned" ]]; then
  echo "visual: package.json pins @playwright/test $pinned but $installed is installed. Run pnpm install." >&2
  exit 1
fi
if [[ "$installed" != "$image_version" ]]; then
  echo "visual: Playwright $installed is installed but scripts/visual.sh pins the image of $image_version. Update image_version and image_digest (CLAUDE.md, Visual checks)." >&2
  exit 1
fi
image="mcr.microsoft.com/playwright:v$image_version-noble@$image_digest"

# The installed playwright-core (@playwright/test → playwright → core).
core=$(node -e '
  const { createRequire } = require("node:module");
  const { realpathSync } = require("node:fs");
  const { dirname } = require("node:path");
  const test = createRequire(require.resolve("@playwright/test/package.json"));
  const playwright = createRequire(test.resolve("playwright/package.json"));
  console.log(realpathSync(dirname(playwright.resolve("playwright-core/package.json"))));
')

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
  --volume "$core:/opt/playwright-core:ro" \
  "$image" \
  node /opt/playwright-core/cli.js run-server --port "$port" --host 0.0.0.0 \
  >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT

ready=""
for _ in $(seq 1 120); do
  if docker logs "$name" 2>&1 | grep -q "Listening on"; then
    ready=1
    break
  fi
  if ! docker container inspect "$name" >/dev/null 2>&1; then
    echo "visual: the Playwright container stopped before it was ready." >&2
    exit 1
  fi
  sleep 1
done
if [[ -z "$ready" ]]; then
  echo "visual: the Playwright server did not start within 120 s:" >&2
  docker logs "$name" >&2 || true
  exit 1
fi

export NETRICS_VISUAL_WS_ENDPOINT="ws://127.0.0.1:$port/"

# The first filter argument (not an option, nor an option's value).
filter=""
expects_value=""
expects_mode=""
for argument in "$@"; do
  if [[ -n "$expects_value" ]]; then
    expects_value=""
    continue
  fi
  # --update-snapshots takes an optional mode (`--update-snapshots all`).
  if [[ -n "$expects_mode" ]]; then
    expects_mode=""
    case "$argument" in
      all | changed | missing | none) continue ;;
    esac
  fi
  case "$argument" in
    -u | --update-snapshots)
      expects_mode=1
      ;;
    -g | --grep | --grep-invert | --project | --shard | -j | --workers | \
      --repeat-each | --retries | --timeout | --max-failures | --reporter | \
      -c | --config | --output | --trace)
      expects_value=1
      ;;
    -*) ;;
    *)
      filter="$argument"
      break
      ;;
  esac
done

run() {
  pnpm exec playwright test --config playwright.visual.config.ts "$@"
}

if [[ -n "${NETRICS_VISUAL_SUITE:-}" ]]; then
  run "$@"
elif [[ "$filter" == admin* ]]; then
  NETRICS_VISUAL_SUITE=admin run "$@"
elif [[ -n "$filter" ]]; then
  run "$@"
else
  status=0
  run "$@" || status=$?
  NETRICS_VISUAL_SUITE=admin run "$@" || status=$?
  exit "$status"
fi
