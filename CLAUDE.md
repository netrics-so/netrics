# Working on netrics

Orientation for contributors and coding agents. Product and architecture live
in `docs/`; this file is how to work in the repository.

## Where things are

- Plan: `docs/milestones/README.md` (sequence and current status), and GitHub
  milestones and issues, which are the source of truth for open work. The
  project board is "netrics roadmap".
- Decisions: `docs/decisions/` (ADRs). Record a new one when a choice is
  hard to reverse (schema identity, auth model, SDK contract).
- API contract: `packages/contracts` (zod) and the generated
  `packages/contracts/openapi.json`.
- Self-hosting: `deploy/compose/` (install, upgrade, backup).
- Releases: `docs/release.md`. Every `main` commit is built, signed and
  deployed; a `vX.Y.Z` tag on a `main` commit promotes those images to a
  version for self-hosters (no rebuild). Actions are pinned by SHA.
- Hosted-service infrastructure lives in private repositories (release and env
  as code, DNS as code). Never put production details in this public repo.

## Local setup

```sh
pnpm setup          # install, start Postgres (docker), build, migrate
pnpm dev            # web :3000 + api :3001
```

Tests need a PostgreSQL server they can create databases on:
`NETRICS_TEST_ADMIN_URL=postgres://netrics:netrics@localhost:5433/postgres pnpm test`
(`pnpm db:up` starts one on 5433).

Browser journeys (Playwright, `e2e/`) run against a migrated database:
`pnpm exec playwright install chromium` once, then `pnpm e2e` (the
journeys use Chromium; the visual checks bring their own browsers in a
container). It reuses a running `pnpm dev`, or starts the built API and
web app (`pnpm build`) itself. CI runs them in one job per language and
shard, each on its own database (`pnpm e2e --project=de --shard=2/3`
runs one locally); the required check `e2e` passes when all of them do.
CI runs on pull requests and on pushes to `main` (every job); a push to the
integration branch `redesign/web-ui` (a squash merge) runs only `check`.
`pnpm e2e:mail` runs the journeys with mail (`e2e/mail/`, in CI the job
`e2e (mail)`, also under `e2e`) on a stack of their own whose API mails
to an in-memory sink on 127.0.0.1 (`e2e/support/mail-sink.ts`), so the
address confirmation's gate is on there and nowhere else, and which names
invented terms, so every sign-up there shows and needs the terms box. The
sink's SMTP port is fixed by `NETRICS_E2E_MAIL_PORT` (default 3225), so
two checkouts running it at once each set their own.

### Web UI

New admin UI is built only from `@netrics/ui` (`packages/ui`, ADR 0033):
its components, tokens and Tailwind theme. Pages do not restyle components
locally and add no page CSS; a missing component or variant is added to
the package and its gallery first. `packages/ui/README.md` has the rules,
the token list and how to add a component. No old admin CSS is left:
what a dashboard surface still read of `globals.css` moved to `tv.css`
and the file went in stage 6 of milestone 18 (the folder
`apps/web/src/app/styles/` in stage 5); TV mode, kiosks and the
Studio canvas keep `tv.css` and are not touched; the one exception, the
Studio's editing overlay and its root entry (stage 5), is stated in
`docs/superpowers/specs/2026-12-23-web-ui-studio-design.md`. Lint holds
all of `apps/web/src` to the tokens except the dashboard surfaces listed
in `DASHBOARD_SURFACES_WEB` (`eslint.config.mjs`).
Every dirty editor registers a leave guard (`lib/leave-guard.ts`); a
flyout does it through `GuardedFlyout`, and a form in a flyout takes its
lifecycle from `components/form-flyout.tsx` (a new form per opening, the
discard question, close after save, a failed save at the top).

### Visual checks

`pnpm visual` compares screenshots of the component gallery (`/gallery`,
every size, language and theme in Chromium, WebKit and Firefox) and of TV
mode, a kiosk and the Studio canvas (Chromium; the canvas on its fixed-size
page `/gallery/studio-canvas`) with the baselines in
`e2e/visual/__screenshots__/`, and runs axe on the gallery. Needs Docker,
`pnpm build` and a migrated database. Extra arguments go to
`playwright test` (`pnpm visual gallery --project=webkit`).

- Baselines come only from the pinned container: `scripts/visual.sh` runs
  WebKit, Firefox and Chromium in the official Playwright image of the
  installed Playwright version (linux/amd64, also on a Mac, pinned by
  digest, running the installed `playwright-core`), and the tests and
  servers on the host. Never make baselines with a local browser: the
  config's global setup refuses a browser that does not report Linux
  x86_64 (`e2e/visual/global-setup.ts`).
- Upgrading Playwright: set `image_version` in `scripts/visual.sh` to the
  new version and `image_digest` to the linux/amd64 digest that
  `docker buildx imagetools inspect mcr.microsoft.com/playwright:v<version>-noble`
  lists, then `pnpm visual:update` and review every changed image. Then
  run `tv-safety` and compare the harness (`/gallery/studio-canvas`) with
  the live Studio again: its pictures depend on how Chromium composites
  and dithers (`apps/web/src/app/gallery/studio-canvas/boxes.ts`).
- After an intended change: `pnpm build`, then `pnpm visual:update`, look
  at every changed image, commit them with the change. A missing baseline
  fails `pnpm visual`. A filter keeps a run short
  (`pnpm visual:update gallery -g "phone-de"`).
- `NETRICS_VISUAL_SECTIONS=split-pane,cards pnpm visual:update gallery`
  snaps and checks only those gallery sections or layers (ids as in
  `SECTIONS` and `LAYERS` of `gallery.visual.spec.ts`, `page-frame` for
  the page frame), with the final axe run on them only: minutes instead
  of half an hour. Local runs only; the global setup refuses it in CI.
- `pnpm visual:update` rewrites only images that fail the comparison; a
  change below the threshold (a faint colour change) stays in the old
  baseline. Delete those images and run it again to take them.
- Like `pnpm e2e`, it uses `DATABASE_URL` and moves its ports with
  `NETRICS_E2E_WEB_PORT`, `NETRICS_E2E_API_PORT` and
  `NETRICS_VISUAL_PORT` (the `admin` suite's mail sink also with
  `NETRICS_E2E_MAIL_PORT`); its API runs with `NETRICS_EXCHANGE_RATES=off`,
  as CI's does (`playwright.visual.config.ts`; set `ecb` to override);
  `NETRICS_VISUAL_WORKERS` sets the parallel
  workers (default 4). Tests run fully parallel (one test per
  variant), so workers and shards split the gallery too. CI runs
  the gallery spec in its own jobs (WebKit in four shards, Chromium and
  Firefox in two), the Build area's `build.visual.spec` in one job per
  engine, the Admin area's and the entry pages' `admin.visual.spec` (and
  the `admin-<name>.visual.spec` files beside it) in
  one job per engine, the Studio's states (`studio-<name>.visual.spec`)
  in three Chromium shards and one job each in WebKit and Firefox, and
  every other spec in one job per engine, three workers each
  (`NETRICS_VISUAL_SUITE=gallery|build|admin|studio|pages`,
  `e2e/visual/suite.ts`; unset runs all but `admin`); the required check
  `visual` passes when all of them do.
- The `admin` suite runs on its own stack (the API sends mail to the sink
  and names invented terms, `e2e/support/stack.ts`): `pnpm visual admin`
  runs it, and `pnpm visual` without a filter runs the other suites and
  then it.
- The dashboard surfaces' baselines (`tv-safety.visual.spec`) must not
  change during the web UI redesign. Each of their pictures passes
  Playwright's comparison and then an exact one
  (`e2e/visual/surface-snap.ts`, `exact-compare.ts`): every pixel within
  1 level per channel of the baseline, anti-aliased pixels included, no
  share of pixels allowed to differ (masked areas, such as the clock, and
  their one-pixel edge are left out; each mask must match a masked box of
  the baseline, and all of them cover at most 2 % of the image). The
  failure names the image, the number of pixels beyond 1 level, the
  largest difference and where. Each picture is taken after the page is
  drawn anew (`surface-snap.ts`, `repaint`), so it shows the settled
  frame, not what a slide's enter motion left in Chromium's tiles (#1418):
  the wall check is 13 images, all exact, the same in every run.
  `pnpm visual:update` rewrites a `tv-safety` baseline only when
  Playwright's comparison fails; a change only the exact check sees fails
  the run and is not written. A passing run writes nothing, so a clean
  `git status` afterwards proves nothing by itself: the exact check is
  the proof. `--update-snapshots=all` or a deleted PNG does rewrite a
  baseline without the exact check, and only `git status` shows it:
  during the redesign a `tv-safety` retake needs the owner's consent,
  also after a Playwright upgrade whose images fail only the exact check.
  `e2e/visual/exact-pending.ts` would list an image the owner keeps
  pending (with its issue and its exact differing pixels); it is empty,
  and only the owner adds an entry.
- `/gallery/studio-canvas` (the Studio canvas and two device previews at
  the box today's Studio gives them) exists only when
  `NETRICS_VISUAL_HARNESS=on`, read at request time; only the visual
  checks' web server sets it (`playwright.visual.config.ts`), so it is not
  found anywhere else.
- `pnpm e2e` does not run the visual specs (`testIgnore` in
  playwright.config.ts).

## Definition of done for a change

1. Branch from `main`; one issue per PR, with `Closes #N` in the body.
2. `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, and
   `pnpm openapi:check` when routes or contracts change (`pnpm openapi`
   regenerates).
3. Tests prove the behaviour. For fixes, include a test that fails on the old
   code. Timing-sensitive suites should pass repeated runs.
4. Schema changes: a drizzle migration (`pnpm db:generate`; hand-edit when
   the generated order is unsafe), tried on data in the previous shape.
   Migrations only move forward, and production data must survive them.
5. Check behaviour where it runs: a real browser for UI flows (`pnpm e2e`
   covers the journeys in `e2e/`; extend it when a flow changes), built
   images for deploy changes.
6. Squash-merge after CI is green (`check`, `docker`, `e2e`, `migrations`,
   `selfhost`, `visual`, `web-build-env`, and `netrics-tv` when it runs).
   A merge to `main` publishes
   images and deploys the hosted service; confirm the new commit on
   `/health/live`.
   Exception (owner, 2026-12-26): for the web UI redesign, the pull
   requests that take `main` into the integration branch
   `redesign/web-ui` and the final pull request that merges
   `redesign/web-ui` into `main` are merged with a merge commit, to keep
   `main` as an ancestor and the per-task history.

## Brand

Logo, colours, typeface and usage rules come from the public repository
`netrics-so/brand` (`BRAND.md`), the single source of truth for the brand.

- Before touching a logo, icon, favicon, brand colour or the typeface, read
  `BRAND.md` there and follow it.
- Copy files from that repository; never redraw, recolour or hand-edit them
  here. Use its colour tokens instead of new hex values.
- When you add, move or update a copy here, update the table "Where the
  brand is used" in `BRAND.md` in the same change.

## Invariants that must hold

- Tenant isolation is enforced twice: RLS under the unprivileged
  `netrics_app` role, and explicit `workspace_id` predicates in queries. The
  server refuses to start as a superuser or BYPASSRLS role.
- Secrets never appear in logs, errors, API responses or the repository.
  Credentials are AES-GCM envelopes bound to their connection.
- Connector code only reaches the network through `runtime.fetch`
  (allowlisted egress). Contract tests run offline.
- One source, same commit: nothing environment-specific at build time.
  Self-hosters run the signed images. The hosted service runs the same server
  image and builds the web frontend on Vercel from the same commit and
  lockfile, with configuration read at request time (ADR 0013). The CI job
  `web-build-env` (`pnpm web:build-check`) builds the web app with and
  without sample `NETRICS_*` values and fails if the output differs; no
  `NEXT_PUBLIC_*` other than `NEXT_PUBLIC_APP_VERSION` and
  `NEXT_PUBLIC_GIT_SHA` exists (`web-build-env.test.ts`).
- Packages depend inward only (`PACKAGE_LAYERS` in `eslint.config.mjs`, enforced
  by lint): `domain` imports nothing, and apps compose the concrete connectors.
- Pin dependencies exactly, and avoid releases younger than a few days.
