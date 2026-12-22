# Web UI Admin Area, Sign-in and First Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every page that is not Build or Data (Team, Projects, Settings, the six auth pages, "Name your workspace", account, status, the pairing page's frame, not found and errors, the deployment notice) on `@netrics/ui` with the real brand, put address confirmation and terms acceptance in front of a new account's first workspace, and delete `auth.css` and the stage 4 parts of `globals.css`.

**Architecture:** Two frames replace every one-off frame outside a workspace: `EntryFrame` (package) for a person without a workspace and `SiteFrame` (app) for signed-in pages that belong to none; the first run ends in the shell on the Overview's "Get started" card, whose steps open the real flows. The Admin area takes the list, flyout and settings patterns of stages 2 and 3; every change of access goes through `useConfirmation`, every form in a flyout through `components/form-flyout.tsx`. The API changes in two places only, both inside `apps/server/src/auth/` and the two routes that create a workspace: address confirmation (the library's three routes closed in the bridge, three routes of our own, a gate on creating a workspace, one budget for mails to unproven addresses) and terms acceptance (two optional values, a check in the account-creation hook, three columns).

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, Base UI through `@netrics/ui`, Lucide, Fastify, better-auth 1.7.25, drizzle, PostgreSQL, zod contracts with generated OpenAPI, Vitest, Playwright 1.65.1 (Chromium, WebKit, Firefox), axe-core.

**Spec:** `docs/superpowers/specs/2026-12-21-web-ui-admin-auth-design.md` (binding for this stage; approved by the owner on 2026-12-21, nothing in it is reopened), on top of `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, `2026-12-08-web-ui-data-area-design.md` and `2026-12-13-web-ui-build-area-design.md`. Read them, `packages/ui/README.md` and the root `CLAUDE.md` before any task. `ws/` below stands for `apps/web/src/app/workspaces/[workspaceId]/`, `W` for `apps/web/src`, `S` for `apps/server/src`, `D` for `packages/database`.

## Global Constraints

- All work targets `redesign/web-ui`, never `main`. One GitHub issue per task, one PR per issue into `redesign/web-ui`, `Closes #N` in the body, squash-merge on green CI. Commits are signed. Work only in the worktree you were given. Never commit `apps/web/next-env.d.ts`.
- Before every PR: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`; `pnpm web:build-check`; `pnpm openapi:check` when a route or contract changed (`pnpm openapi` regenerates). Server and database suites need `NETRICS_TEST_ADMIN_URL=postgres://netrics:netrics@localhost:5433/postgres` (`pnpm db:up`).
- **The API changes only in Tasks 4, 5 and 6**, and only as they say. Every other task shows what today's endpoints return. A fix that needs the API beyond that gets its own issue and a line in the milestone's merge note.
- **Security rules** (they weigh more here than in any stage before): tenant isolation twice (RLS and explicit `workspace_id` predicates; no workspace-scoped query changes in this stage, `cross-workspace.test.ts` stays green); secrets never in logs, errors, API responses or the repository; a token, link or key is shown once and held in component state only (never URL state, a notice, `sessionStorage`, `localStorage` or a log); destructive and privilege-changing actions ask through `useConfirmation` with a title that names the person or thing and the change; no auth page weakens a protection listed in the spec's "Protections that exist and are kept". `W/lib/auth.ts` stays the only file that touches better-auth; `W/lib/next-path.ts` and `W/lib/auth-errors.ts` are not changed in meaning.
- Exact values, never rounded or renamed: confirmation link lifetime 24 hours (`VERIFICATION_TTL_SECONDS = 24 * 60 * 60`); 5 sends in 15 minutes per account and per client address; at most 3 address changes per account in 24 hours; resend cooldown in the page 60 seconds; invitation link 7 days; reset link 1 hour; password at least 8 characters; names at most 100 characters; error codes `email_not_confirmed`, `email_already_confirmed`, `email_unusable`, `email_send_limit`, `email_change_limit`, `confirmation_link_invalid`, `TERMS_NOT_ACCEPTED`; headers `x-netrics-terms-accepted`, `x-netrics-invitation-token`, `x-netrics-setup-token`; values `NETRICS_TERMS_URL`, `NETRICS_PRIVACY_URL`; migrations `0113` and `0114` (the next two free numbers if the integration branch took these meanwhile; say so in the PR and in the milestone).
- Pages are built only from `@netrics/ui` components, tokens and the Tailwind theme. No page CSS, no new stylesheet (`eslint.layering.test.ts` lists every CSS file), no `className` that changes a component's colour, radius, size or type, no `data-slot` selector and no package internals in a page. A missing component or variant is added to `packages/ui` and its gallery first.
- `packages/ui`: no Next.js, no message catalogs, no data fetching; text arrives as props or children; every component passes `NativeAttributes` and its family's test checks that; parts carry `data-slot`; tests sit beside the component (`// @vitest-environment jsdom`); imports inside the package are `#components/<name>` and `#lib/<name>`. Prop naming: `title` for a heading, `label` for a control's or landmark's accessible name, `description` for the line under either (`prop-naming.test.ts`).
- Tokens only: no raw colours (the four `--brand-*` tokens live in `tokens.css`, the one file with raw colours, and only `Logo` and `EntryFrame`'s brand pane read them), no ad-hoc breakpoints (720, 900, 1020, 1280 px as `phone`, `compact`, `narrow`, `wide`), no numeric durations, no shadow outside the shadow tokens. Controls 40 px, small 32 px, inputs 44 px, 14 px base text. Every animation respects `prefers-reduced-motion`. Signal orange appears in the logo and nowhere else; `--accent` equals ink.
- Page rules from stage 3's fix rounds, binding from the first commit: `PageHeader` actions are data (`PageActionProps[]`, never elements); at most one `Banner` per page (a flyout or the entry block has its own one); hrefs come from one links module per area (`W/lib/admin-links.ts`, `W/lib/entry-links.ts`, the existing `W/lib/build-links.ts`), never a template string in a page; a form in a flyout takes its lifecycle from `W/components/form-flyout.tsx` (`useOpenings`, `useFormFlyout`, `FormFailure`, `useUnchangedReason`) inside a `GuardedFlyout` opened by `useFlyoutParam` (the new-workspace flyout is the shell's own state, not URL state: spec "New workspace"), never a per-page copy; a wizard takes the shared install core/shell pattern (this stage builds none: the first run is not a wizard); every dirty editor registers `useLeaveGuard(dirty, …, { history: true })` and follows "Leave guard and URL state" in `packages/ui/README.md`.
- **Boundary files.** No `loading.tsx`, `error.tsx` or `not-found.tsx` is added where it can reach TV mode, a kiosk or the Studio: none at `ws/` itself, none added at or above `ws/dashboards/[dashboardId]/` (the two stage 3 left at `[dashboardId]/` stay), none in `app/(screen)/`. Admin pages get theirs inside their own folder (`ws/team/`, `ws/settings/(page)/`, `ws/settings/projects/`). `app/not-found.tsx` and `app/global-error.tsx` are the only root-level ones (Task 19 says why `error.tsx` is not); `app/not-found.tsx` reaches TV mode for an unknown dashboard or a non-member on purpose.
- **Surfaces untouched:** `W/components/studio/*`, `components/studio-editor/*`, `components/scroll/*`, `components/theme-preview.tsx`, `--t-*` variables, `tv.css`, `…/tv`, the kiosk's two files (moved byte for byte in Task 10, nothing else), `connectTvHref`, `components/project-select.tsx`. The nine baselines in `e2e/visual/__screenshots__/tv-safety.visual.spec/` stay byte-identical in every task: `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing.
- Every string comes from the typed catalogs `W/messages/<area>/{en,de}.ts` (this stage edits `auth`, `account`, `settings`, `workspace`, `shell`, `common`, `sources`, `api-errors` and `gallery`; today Team's strings are `settings.members`, the status page's `settings.statusPage`, and the deployment notice's the top-level group `deployNotice` in `settings`: a task that rebuilds a page moves its strings to the area named in its Files), in English and German in the same PR. German addresses the reader with the informal "du". The product's name is always lowercase, also at the start of a sentence. Where this plan gives one language only, the other is the implementer's and is listed in the PR body. Keys nobody reads any more are deleted in the same PR.
- URLs stay. `/welcome` keeps answering (it redirects). The only new URL is `/confirm-email`. No parameter written by this stage holds a secret, except `?next=/invite/<token>` on the invitation's sign-in link, kept as today.
- Baselines come only from `pnpm build && pnpm visual:update …` in the pinned container (`scripts/visual.sh`), never from a local browser. Look at every new or changed image before committing it. Check `df -h` on the repository's volume before the first container run and stop under 30 GB free. `docker run --rm` only; never prune volumes.
- **Baseline cap: the stage adds at most 340.** Each task states its allowance and adds no more. The sum is 308: gallery 48 (Task 3) and pages 260 (Tasks 9, 14, 15, 17, 18, 22: 10 each; Tasks 16, 19, 20, 21, 23: 20 each; Tasks 12, 13: 30 each; Task 11: 40); every other task adds none; 32 stay in reserve for the final review. A task that needs another state drops one of its own. A new gallery section is snapped at phone, tablet and laptop, not wide (36); a page state uses the reduced set of `forEachPageVariant` (10). Every page state, whatever its snapshot variant, passes `expectNoA11yViolations` (laptop in both themes, phone in light) and `expectNoHorizontalOverflow` at 320 px, in German for the entry pages; states without a baseline are asserted by a journey or component test and by axe. Each engine's CI job stays under the budget in `ci.yml`.
- Visual seeds contain nothing date-dependent or random in what is snapped: fixed names, addresses under `example.org` that are the same in every run of a test (Task 1: derived from the test's own title, never from a clock, a counter or a random id), timestamps before the paused clock; a value the server stamps with the real time (Joined, Created, Expires, "Checked at") is masked, and the state's line says which.
- Journeys select by role, label or test id, never by CSS class, and wait for hydration with the shared helpers (`hydrated(locator)` from `e2e/support/hydrated.ts`, `gotoReady` from `e2e/support/ready.ts`) before the first click or key on a freshly loaded page. Each journey a task names is run before the change and after it, in both projects: `pnpm e2e <file> --project=en --project=de`.
- Files several lanes append to (`e2e/visual/admin.visual.spec.ts`, `eslint.config.mjs`, the catalogs, `docs/milestones/18-web-ui-redesign.md`, `packages/ui/README.md`, `W/app/globals.css` with `globals-css.test.ts`, `W/lib/api.ts`): rebase on `redesign/web-ui` before the PR; each task adds its states as its own top-level `test.describe` at the end of `admin.visual.spec.ts` and its keys in its own catalog object; such conflicts keep both sides.
- `LEGACY_WEB` (`eslint.config.mjs`) only shrinks. Task 1 lists the stage 4 files one by one; a task that replaces or moves a listed file removes or repaths its entry. New files are never listed. When CSS is removed, a class name built from a template (`` `role-${role}` ``) counts as used: search the prefix, not only the whole name.
- Dependencies pinned exactly, no release younger than a few days; look up current documentation (Context7) before using a Base UI, Next.js, Playwright, Fastify, drizzle or better-auth API from memory, and read the library's source in `node_modules` where a step rests on its behaviour. No new dependency is expected (the mail sink is written on `node:net`).
- No new `NEXT_PUBLIC_*`; the web build stays identical with and without `NETRICS_*` values (`pnpm web:build-check`). CSP unchanged, no CDN.
- Docs state contract and migration changes truthfully, with the deploy note (Task 24 writes the merge note; Tasks 4 to 6 write their own lines when they land).
- The repository is public: no production details, no private repository content, no real names or addresses in fixtures. The hosted service's terms addresses are never written here.
- The PR body lists every choice a user sees (columns and priorities, wording in both languages, icons, the order of a form's fields), so the owner can review it on the running app. Before the PR, look at the page in a real browser in both themes at 375 and 1280 px, in German once, and use it with the keyboard only.

## Review Focus

Input classes most likely to bite a real person that no page test would otherwise exercise. Each has a named test in the tasks listed.

1. **A stranger, a scanner or the wrong account at the confirmation doors.** A signed-out caller of the library's three closed routes in every spelling (`/api/auth/verify-email/`, `//verify-email`, `/Verify-Email`, `%76erify-email`, GET and POST); a resend whose body names another address; a link that is opened but not pressed; account A's link pressed in a browser signed in as B; a used, expired, forged or truncated token; a token for an address that is confirmed already. (Task 4: `closed-paths.test.ts`, "the three library routes answer the same 404 …", "confirm with B's session …"; Task 5: "a body that names another address is ignored"; Task 12: `confirm-address-journey` "opening the link confirms nothing", "A's link in B's browser")
2. **People the gate must not stop, and accounts in a state the pages do not expect.** An account confirmed at creation (emailed invitation, first setup) must get no confirmation mail; accounts that existed before migration `0113`; an installation without mail; an installation that turns mail on later; an unconfirmed account whose other tab confirmed meanwhile and whose stale form meets 403 `email_not_confirmed`; an old web app against the new API and the reverse (contract defaults); accepting an emailed invitation with an unconfirmed account. (Task 4: "no mail for an account marked confirmed at creation", the `0113` migration test, "a setup status without emailConfirmation parses as \"off\""; Task 16: "403 email_not_confirmed reloads into the step")
3. **Budgets and races around mails to unproven addresses.** The sixth send from a new client address and from a new account on the same address; two resends at the same instant with one send left; a change to an address that has an account (it must count); a confirmation that lands between the change's check and its write; a failure after the login record was written and before the app's user row; a double click on "Send the link again" and "Change address and send". (Task 5: "two parallel sends with one left: one 204, one 429", "a change after the account was confirmed in between writes nothing", "a refused second write leaves both rows on the old address"; Task 12: "a double click sends one request")
4. **Access changes that meet a changed world.** The only owner demoting, removing or leaving themselves; a member removed by someone else while their flyout is open (404); an actor demoted while the question is open (403); `?member=` of an unknown id or of a member the reader may not change; `?invite=1` opened by a viewer; a double click on the question's button; leaving, after which every read of the workspace is 404; the invitation link without mail (in no URL, notice, storage or log; closed uncopied; reloaded). (Task 20: `team.test.ts` pairs, `team-journey` "the only owner …", "a member removed elsewhere …", "leaving does a full load of / and reads nothing of the workspace after the answer"; Task 21: "the link is in component state only", "a viewer who opens ?invite=1 gets no flyout")
5. **Hostile or stale input in the entry pages' URLs and headers, and secrets that must not travel.** `?next=//host`, `/\host`, `https://…`, a `next` carried to another page; the setup `?token=` left in history after success; reset, setup, invitation and confirm URLs without `no-referrer` and `no-store`; the terms header missing, with one address, with the addresses swapped, with older addresses, and a setup-token header sent to an installation with open sign-up to skip the terms; a typed value or a library message echoed in an error; a link or token in the API log. (Task 6: "a setup-token header on an open installation does not exempt", the header cases; Task 4 and 5: "no log line holds the token or the link"; Task 11: `next` cases and "no typed value appears in any error"; Task 13: the four routes' headers; Task 14: "Back after setup does not return to the token's URL")

---

## File Structure

- `packages/ui/src/brand/`: byte-identical copies of the brand's SVG files and `manifest.json` (checksums). `packages/ui/src/components/`: new `logo`, `entry-frame`, `password-input`; changed `field`, `data-table`, `data-table-parts`. `packages/ui/src/styles/tokens.css`: the four `--brand-*` tokens; `button.tsx`: the `data-accent-buttons` variant removed. Gallery: new section `entry`, new page `W/app/gallery/entry-frame/`, new page `W/app/gallery/outside-shell/`; `look-switcher.tsx` and `W/fonts/candidates/` deleted.
- `S/auth/`: `index.ts` (the service), new `closed-paths.ts`, `email-confirmation.ts` (confirm, resend, the mail's link), `email-budget.ts` (constants), `terms.ts`. `S/routes/session.ts`: the three new routes and the gate on `/bootstrap`; `S/routes/workspaces.ts`: the gate on `POST /workspaces`; `S/routes/invitations.ts`: accept confirms. `S/env.ts`: the two terms values. `S/link-lifetimes.ts`: `VERIFICATION_TTL_SECONDS`.
- `D/drizzle/0113_email_confirmation.sql`, `0114_terms_acceptance.sql`; `D/src/email-confirmation.ts` (budget rows, the address change), `D/src/schema.ts`, `users.ts`, `invitations.ts`, with a migration test each.
- `packages/contracts/src/index.ts`: setup status (`emailConfirmation`, `terms`), `meResponseSchema.user.emailConfirmed`, the three routes' schemas, the terms header's name and value; `openapi.json` regenerated.
- `W/app/(entry)/`: today's `(auth)` pages, `/` (from `(onboarding)`), `confirm-email/`, with `layout.tsx` (the entry frame) and `error.tsx`. `W/app/(site)/`: `layout.tsx` (the site frame), `error.tsx`, account, status, `devices/approve`. `W/app/(screen)/kiosk/`: the kiosk, moved. `W/app/not-found.tsx`, `global-error.tsx`, `icon.svg`, `favicon.ico`, `apple-icon.png`.
- `W/components/entry/`: `entry-shell.tsx` (the frame with logo, brand pane and footer), `entry-block.tsx`, `use-entry-form.ts` (these three with Task 3), `auth-failure.ts`, `terms-field.tsx`, `use-address-confirmation.ts`, `confirm-step.tsx`, `confirm-landing.tsx`. `W/components/site/site-frame.tsx`. `W/components/workspace/new-workspace-form.tsx`, `use-new-workspace.ts`. `W/components/shell/`: `new-workspace-flyout.tsx`, `outside-shell-notices.tsx`; `logo.tsx` deleted.
- `W/lib/`: new `entry-links.ts`, `admin-links.ts` (both with Task 1), `home-step.ts`, `team.ts`, `projects.ts`, `deploy-notices.ts`; changed `api.ts`, `overview.ts`, `preferences.ts`, `password-reset.ts`, `auth-errors.ts`, `notify/*`, `commands/built-in.ts`; `onboarding.ts` folded into `overview.ts`.
- `ws/team/`, `ws/settings/projects/`, `ws/settings/` rebuilt in place; `ws/welcome/page.tsx` (a redirect; moved out of `(onboarding)`); `ws/(overview)/get-started.tsx` changed.
- `e2e/`: new journeys (`sign-in`, `password-reset`, `invitation`, `first-run`, `team`, `settings`, `account`, `outside-shell`); `e2e/mail/` with `playwright.mail.config.ts` (project `mail`), `e2e/support/mail-sink.ts`, `mail.ts`, `stack.ts`, `entry.ts`; `e2e/visual/admin.visual.spec.ts`, `admin-seed.ts`, `admin-page.ts`.
- Deleted by the stage: `W/app/styles/auth.css`, `W/components/nav.tsx`, `W/components/onboarding/**`, `W/app/(onboarding)/`, `W/app/(auth)/layout.tsx`, the old form files of every rebuilt page.

Lanes after Task 1: lane A (the way in) 2, 3, 11, 13, 14, 12, 15; lane B (the server, then the Admin area) 4, 5, 6, 7, 8, 20, 21, 22, 23; lane C (outside the shell and the first run) 9, 10, 16, 17, 18, 19. Task 24 closes all three. Each task's "Consumes" names what must be merged first.

### Changes against the design's order

The 24 tasks keep the design's numbering and order. Dependencies are added, small shared pieces are placed earlier than the page that first uses them, and one journey moves; nothing else changes. The table at the end of this section is the whole of it.

- **Task 11 also waits for Task 7, Task 15 also waits for Task 7.** The design's table lists 3, 6 (Task 11) and 4, 6, 11 (Task 15). Task 11 snaps the terms box, which exists only on a stack that sets the two addresses, and Task 7 is what gives the `admin` visual suite that stack; Task 15 rewrites the emailed-invitation journey, which runs only in Task 7's `mail` project. Lane B does 7 right after 6, so nobody waits longer.
- **Task 12 also waits for Tasks 9 and 16, Task 17 also waits for Task 10.** The design's prose states two of them and its table omits them ("9 before 12, 16 and 18"; "10 and 17 both touch the pair flyout, 10 first"). Task 16 is new in the list: the confirm step is a block of `/`, and Task 16 is what moves `/` into the entry group and decides which block it shows; Task 12 adds its block to that decision instead of both tasks rewriting the same page.
- **The two links modules come with Task 1, and the app's entry shell with Task 3.** `W/lib/entry-links.ts` and `W/lib/admin-links.ts` are pure and every later task in all three lanes takes hrefs from them; in a page task they would make lanes wait for each other. `EntryShell`, `EntryBlock`, `useEntryForm` and the `(entry)` layout are what Tasks 11, 13 and 16 all stand in, and the design lets 13 and 16 start from Task 3; so Task 3 builds them beside `EntryFrame` (its gallery page then shows the real shell), and each page task moves its own pages into the group.
- **`terms-journey` is written in Task 15, not with its server task (6).** The design says both that the gate's and the terms' journeys "come with their server tasks" and that Task 12 holds the confirm pages' journeys; a journey cannot open a box no page draws yet. Tasks 4 to 6 prove the server in the server suite; `confirm-address-journey` comes with Task 12, `terms-journey` with Task 15 (the last page that shows the box).
- **From the pre-flight scan: Tasks 20, 21, 22 and 23 also wait for Task 2, Task 21 also for Task 16, Task 15 also for Task 12.** The Admin tasks snap the viewport with the top bar and retake `shell-area-admin`, the same images Task 2 retakes with the real logo. Tasks 16 and 21 both edit the palette's built-in commands, their test and `shell-palette.spec.ts`. Task 15 edits the journey Task 12 creates.
- **From the pre-flight scan: three splits come with Task 1 so that no two lanes edit one file.** The create-workspace cases leave `(auth)/auth-forms.test.tsx` for a test beside their form (Tasks 15 and 16); the members and deployment-notice cases leave `settings-i18n.test.tsx` for tests beside their components (Tasks 9, 20, 21 and 23); inviting through the Team page becomes one e2e helper (Tasks 15 and 21).

| Task | Waits for (design's table) | Waits for (this plan) |
| ---- | -------------------------- | --------------------- |
| 11   | 3, 6                       | 3, 6, 7               |
| 12   | 4, 5, 7, 11                | 4, 5, 7, 9, 11, 16    |
| 15   | 4, 6, 11                   | 4, 6, 7, 11, 12       |
| 17   | 16                         | 10, 16                |
| 20   | 8                          | 2, 8                  |
| 21   | 20                         | 16, 20                |
| 22   | 8                          | 2, 8                  |
| 23   | 16                         | 2, 16                 |

### Resolved while planning

Places where the design could not be built as written, with the resolution each task follows. None reopens a decision. The design was amended on the same day to say what follows (its section "Corrections made while planning (2026-12-21)", which also covers the changes of order above); the notes stay here as the reasons.

- **`app/error.tsx` at the root (design, "Not found and errors outside the shell").** A root error boundary would become the boundary of the kiosk (which has none) and of every workspace page without its own, and would draw the site frame on a TV. It is placed in the two route groups instead (`app/(entry)/error.tsx`, `app/(site)/error.tsx`); `app/global-error.tsx` catches the rest as the design asks. (Task 19)
- **"The link shown once" on the `admin` visual stack.** That suite's stack sends mail (the confirm states need it), and with mail the API never returns an invitation link. The state fulfils the one create request in the browser with the contract's answer carrying a fixed link under `example.org`; `invitation-journey` proves the real answer on the default stack. (Task 21)
- **"The deployment notice outside the shell" as a page state.** `DeployWatcher` does nothing in a build without a real commit, which is every build the baselines come from. The two notices are built by a pure function and shown on a gallery page outside the shell (`/gallery/outside-shell`), which the state snaps. (Task 9)
- **A page state for `/setup`.** The design lists it among the entry states and also says no journey can open the page (the test stacks run with open sign-up, where it redirects away). The state is taken on the entry frame's gallery page, which renders the app's real setup form. (Task 14)
- **Migration `0113` and the budget's table.** The design puts the table in `0113` (Task 4) and its use in Task 5. Task 4 creates it with the migration; Task 5 owns every read and write.
- **The `mail` Playwright project** needs an API started with other values than the default stack's, which one config cannot do per project: it is the one project of its own config (`playwright.mail.config.ts`, `pnpm e2e:mail`), one more CI job under the required check `e2e`. For the same reason an unset `NETRICS_VISUAL_SUITE` no longer runs `admin.visual.spec.ts`; `scripts/visual.sh` runs it on its own stack. (Task 7)
- **`globals-css.test.ts`** exists at the repository root (the design did not find it at a45ce248). Task 1 only reads it; Task 24 extends it.
- **The brand's file names** were checked against netrics-so/brand: the files `BRAND.md` names for the web and for the flip exist as named (`assets/web/favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `assets/motion/netrics-flip.svg`). Task 2 records each copy's source path in the manifest; a file a row names but the repository lacks is reported to the owner, never drawn.
- **Status** cited "owner decision 8"; it is owner decision 6 ("The public status page: Unchanged"). No effect on the build.

---

### Task 1: Safety net: take `main`, lint list, the `admin` suite, the auth journeys

**Files:**

- Merge `main` into the task branch (a merge commit, no rebase of the integration branch); `CLAUDE.md` gains `main`'s "Brand" section through it.
- Create: `W/lib/entry-links.ts`, `entry-links.test.ts`, `W/lib/admin-links.ts`, `admin-links.test.ts`; `e2e/visual/admin-seed.ts`, `admin-page.ts`, `admin.visual.spec.ts`; `e2e/support/entry.ts`, `e2e/support/team.ts`; `W/app/(onboarding)/create-workspace-form.test.tsx`, `ws/team/members-manager.test.tsx`, `W/components/deploy-watcher.test.tsx` (the three test splits below); `e2e/sign-in-journey.spec.ts`, `password-reset-journey.spec.ts`, `invitation-journey.spec.ts`, `first-run-journey.spec.ts`, `team-journey.spec.ts`, `settings-journey.spec.ts`, `account-journey.spec.ts`, `outside-shell-journey.spec.ts`
- Modify: `W/lib/build-links.ts` and its test (`teamHref` moves to `admin-links.ts`; its callers repoint), `W/app/(auth)/auth-forms.test.tsx` and `ws/settings/settings-i18n.test.tsx` (cases move out, see below), `e2e/visual/area-page.ts`, `e2e/visual/variants.ts`, `e2e/visual/suite.ts`, `suite.test.ts`, `.github/workflows/ci.yml` (three matrix rows `{ project, suite: admin, shard: 1, shards: 1 }`), `eslint.config.mjs`, `CLAUDE.md` (the `NETRICS_VISUAL_SUITE` sentence)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/entry-links.ts — pure; the one place the pages outside a workspace take their hrefs from
  export function homeHref(options?: { new?: boolean }): string;        // "/" | "/?new=1"
  export function loginHref(options?: { next?: string }): string;       // next only when safeNextPath accepts it
  export function signupHref(): string;  export function setupHref(): string;  export function forgotPasswordHref(): string;
  export function resetPasswordHref(): string;  export function inviteHref(token: string): string;  export function confirmEmailHref(): string;
  export function accountHref(): string;  export function statusHref(): string;
  // W/lib/admin-links.ts — pure; the Admin area's hrefs
  export function overviewHref(workspaceId: string): string;
  export function teamHref(workspaceId: string, options?: { member?: string; invite?: boolean; q?: string }): string;
  export function projectsHref(workspaceId: string, options?: { show?: "archived"; project?: string }): string;   // project: "new" | id
  export function settingsHref(workspaceId: string, anchor?: "delete-workspace"): string;
  // e2e/visual/suite.ts
  export type VisualSuite = "gallery" | "pages" | "build" | "admin";   // admin: admin.visual.spec.ts only; pages ignores gallery, build and admin
  // e2e/support/entry.ts — the pages' own forms, by label (labels read from the `auth` catalog inside the helper)
  export type Account = { name: string; email: string; password: string };
  export function newAccount(locale: Locale): Account;                  // a random address under example.com; journeys only, never a visual seed
  export async function signUpThroughPage(page: Page, locale: Locale, account: Account): Promise<void>;   // /signup, waits for /
  export async function signInThroughPage(page: Page, locale: Locale, account: Pick<Account, "email" | "password">, next?: string): Promise<void>;
  export async function signOutThroughMenu(page: Page, locale: Locale): Promise<void>;
  export async function nameWorkspace(page: Page, locale: Locale, name: string, options?: { demo?: boolean }): Promise<{ workspaceId: string }>;
  // every helper calls hydrated() on the form's submit button before it types
  // e2e/support/team.ts — the one place a journey invites through the Team page (Task 21 rewrites it onto the flyout; the journeys do not change)
  export async function inviteMember(page: Page, locale: Locale, input: { workspaceId: string; email: string; role: "admin" | "editor" | "viewer" }):
    Promise<{ link: string | null }>;   // the link the page shows once, or null when the invitation was mailed
  // e2e/visual/area-page.ts: checkAreaPage gains two options
  //   viewport?: boolean        — snap the viewport as the window shows it (not the target); axe and the 320 px check still use `target`
  //   checkLocale?: "de"        — set by entryVariants' check-only tests: the state is opened and checked in German
  // e2e/visual/variants.ts
  export function entryVariants(body: (v: Variant) => void): void;
  // forEachPageVariant's reduced English set for the pictures, plus three Chromium tests that only check (no picture):
  // phone-de-light, laptop-de-light, laptop-de-dark — so an entry state's axe and 320 px checks run in German
  // e2e/visual/admin-seed.ts
  export type AdminSeedOptions = { locale?: Locale; role?: "owner" | "viewer"; members?: boolean; invitations?: boolean;
    projects?: boolean; demo?: boolean;                                     // demo: the workspace is made with demo data
    account?: "confirmed" | "unconfirmed" | "none";                         // none: no account at all (signed-out states)
    workspace?: boolean;                                                    // false: a signed-in account without a workspace (default true)
    salt?: string };                                                        // a second seed inside one test
  export type AdminWorkspace = AreaSeed & { email: string; members: { owner: string; admin: string; editor: string; viewer: string } | null;
    invitations: { open: string } | null; projects: { active: [string, string]; archived: string } | null;
    addresses: Record<"owner" | "admin" | "editor" | "viewer" | "invited", string>; names: Record<string, string> };
  export function seedTag(testInfo: TestInfo, salt?: string): string;      // the first 8 hex digits of sha256(project name + the test's title path + salt)
  export async function seedAdminWorkspace(page: Page, testInfo: TestInfo, options?: AdminSeedOptions): Promise<AdminWorkspace>;
  // Addresses: `<role>.<seedTag>@example.org` (dana.3fa9c1d2@example.org): unique per test and engine, so parallel variant tests never
  //   meet, and the same in every run, so the picture's text is the same in every run and no address is masked. Names are fixed
  //   ("Dana Müller", "Mobile apps", "Acme") and not unique.
  // Before it signs up, the seed retires what an earlier run on the same database left under its addresses: through
  //   e2e/support/owner-db.ts, `update auth."user"` and `update users` set email = 'retired-<uuid>@example.org' where email is one of them.
  // Members are rows, not invitations: for each of admin, editor and viewer the seed inserts a `users` row (address, fixed display name)
  //   and a `memberships` row through owner-db.ts, as e2e/support/viewer.ts does. No invitation link is needed, so the seed is the same
  //   on the default stack and on a stack that sends mail. `invitations: { open }` is one invitation made through the API route for
  //   the `invited` address and never accepted. `account: "none"` returns workspaceId "" and signs nobody in.
  // e2e/visual/admin-page.ts
  export function openAdminPage(page: Page, context: BrowserContext, v: Variant, path: (seed: AdminWorkspace) => string,
    seed?: Omit<AdminSeedOptions, "locale">): Promise<AdminWorkspace>;   // reads test.info() for the seed's tag
  export const checkAdminPage: typeof checkAreaPage;
  export const ENTRY_TARGET = "main";
  // an entry page is snapped as the window shows it (the brand pane lies outside <main>): { viewport: true, target: page.locator(ENTRY_TARGET) },
  // declared with entryVariants. A site page keeps the default target (SiteFrame's data-testid="content").
  ```
- `LEGACY_WEB`: the globs `app/(auth)/**`, `app/(onboarding)/**`, `team/**` and `components/onboarding/**` are replaced by the files that exist under them today, one per line, each marked `// stage 4`; `app/oauth/**` leaves the list (a route handler: it passes the rules). No file is added that a glob did not cover.
- The journeys are written against today's pages with selectors that survive the rebuild (roles, labels, text from the catalogs), exactly the cases of the spec's "Testing", "Journeys". Where today's page cannot do what the new one will (a member leaving, the question on a role change, one Save, the site frame), the case is written now as `test.fixme` with the task number that turns it on in its title (`"(Task 20) an editor leaves and lands on /"`); Task 24 fails on any `fixme` left.
- Three test splits, cases moved without a change (so later tasks on different lanes never edit one file): the `CreateWorkspaceForm` import and cases of `(auth)/auth-forms.test.tsx` go to `(onboarding)/create-workspace-form.test.tsx` (Task 16 deletes it with the form; Task 15 deletes `auth-forms.test.tsx`); the "members manager" cases of `settings-i18n.test.tsx` go to `ws/team/members-manager.test.tsx` (Tasks 20 and 21), its "deploy notice" case to `W/components/deploy-watcher.test.tsx` (Task 9). After the split `settings-i18n.test.tsx` imports nothing from `team/` (Task 23 rewrites what is left).

- [ ] **Step 1:** Merge `main`; `pnpm install`; `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`. Record the baseline: run `projects-journey workspace-delete-journey shell-menus shell-palette shell-navigation overview-journey screen-journey kiosk-tabs tv-mode` in both projects and `pnpm build && pnpm visual` once. Note the result in the PR. All PASS.
- [ ] **Step 2:** Failing tests. `entry-links.test.ts`: each builder; `loginHref({ next })` for `"//example.org"`, `"/\\host"` and `"https://example.org"` gives `/login` with no parameter (Review Focus 5). `admin-links.test.ts`: each builder; defaults leave no empty parameter. `suite.test.ts`: `"admin" matches only admin.visual.spec.ts`; `"pages" ignores gallery, build and admin`. `admin.visual.spec.ts`: two tests without a snapshot: `the admin seed is the same twice` (two `seedAdminWorkspace` calls in one test, `salt` "a" and "b", with members, invitations and projects, each read back through `/v1/me`, the members, invitations and projects lists; ids, tokens and the tag in the addresses normalised; compare equal) and `the seed runs again on a database that holds its addresses` (the same call twice with one salt: the second retires the first's accounts and succeeds). A unit test of `seedTag`: the same for the same test, different for another project, title or salt. Expected: FAIL, modules missing.
- [ ] **Step 3:** The two links modules, the three test splits (`pnpm test` runs the same number of cases as before), suite, CI rows, seed, harness (`viewport`, `checkLocale`, `entryVariants`), the lint list. `pnpm lint` passes with no new disable comment and no new entry; `pnpm test e2e/visual/suite.test.ts` passes.
- [ ] **Step 4:** The eight journeys, each run in both projects until green three times in a row. Cases that must pass on today's code (they are the gate of every later entry task): `sign-in-journey`: `sign up through the page, sign out, sign in`; `a wrong password and an unknown address show the same message` (assert the two alerts' texts are equal); `?next= to a workspace page is followed`; `?next=//example.org and ?next=https://example.org land on /`; `Back after sign-in does not return to /login`; `a signed-in visit to /login moves on`. `password-reset-journey`: `a known and an unknown address get the same answer`; `an invalid link says so and offers a new one`. `invitation-journey` (the admin invites through `inviteMember`, `e2e/support/team.ts`): `the link is shown once`; `a second context creates the account and lands in the workspace with the role`; `the used link says so`; `a signed-in other account is told to sign out`; `a revoked link says so`. `account-journey`: `the language changes`; `a changed password signs a second context out`. `outside-shell-journey`: `/status signed out and signed in`.
- [ ] **Step 5:** `pnpm build && pnpm visual admin`. Expected: PASS, no baseline changed or added (`git status --porcelain e2e/visual/__screenshots__` prints nothing). Commit, PR. Allowance: 0 baselines.

---

### Task 2: The brand: `Logo`, tokens, icons, the decision aid removed

**Files:**

- Create: `packages/ui/src/brand/*.svg` (copies), `packages/ui/src/brand/manifest.json`, `packages/ui/src/brand/brand.test.ts`, `packages/ui/src/brand/generated.ts` (the SVGs as components, written by a script), `packages/ui/scripts/generate-brand.ts`, `packages/ui/src/components/logo.tsx`, `logo.test.tsx`; `W/app/icon.svg`, `W/app/favicon.ico`, `W/app/apple-icon.png`
- Modify: `packages/ui/src/styles/tokens.css`, `tokens.test.ts`, `packages/ui/README.md` ("Tokens": the brand tokens; the `data-accent-buttons` paragraph removed; `Logo`), `W/components/shell/top-bar.tsx` and every importer of `W/components/shell/logo.tsx`, `packages/ui/src/components/button.tsx` and `button.test.tsx` (the three `in-data-accent-buttons:` classes, the comment and the test case about them go), `packages/ui/package.json` (the `brand:generate` script), `W/app/gallery/layout.tsx`, `W/app/gallery/page.tsx`, gallery catalogs, `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md` ("Theme options stay open", "Open, for later stages"), `docs/decisions/0033-*.md` (section 5), `docs/milestones/18-web-ui-redesign.md` (out of scope line): each gets one dated note saying what was decided on 2026-12-21
- Delete: `W/components/shell/logo.tsx`, `W/app/gallery/look-switcher.tsx`, `W/fonts/candidates/**`

**Interfaces:**

- Consumes: Task 1 (`main`'s "Brand" section in `CLAUDE.md`; follow it: copies by hand, never redrawn or recoloured).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // packages/ui/src/components/logo.tsx
  export type LogoVariant = "symbol" | "horizontal" | "board";
  export type LogoProps = { variant: LogoVariant; tone?: "auto" | "on-brand";   // auto (default): the brand's colours on a light surface, the on-dark cut under data-theme="dark" (and system-dark); on-brand: paper on graphite
    label?: string;        // an img role with this name; without it aria-hidden
    flip?: boolean;        // board only: the last tile flips once on mount, 0.8 s, motion-safe only
  } & NativeAttributes;
  // sizes come from the caller's width utility; the component enforces nothing but the aspect ratio and the brand's clear space
  // (¼ of the tile's height) as padding; data-slot="logo", data-variant
  // tokens.css: --brand-signal #FF5A1F, --brand-signal-deep #C93D0A, --brand-graphite #161A21, --brand-paper #F4F2EE
  // manifest.json: [{ file, source (path in netrics-so/brand), sha256 }]; the brand repository's commit is named once at the top
  ```
- Copies: the horizontal lockup and its on-dark cut, the symbol and its on-dark or paper cut, the small symbol, the board and its paper cut, and for the web icons the brand's favicon SVG, `.ico` and apple-touch PNG. `pnpm --filter @netrics/ui brand:generate` rewrites `generated.ts` from the copies (paths only: no path data is typed by hand).
- The shell's top bar shows `Logo variant="horizontal"` at the size the placeholder had (never under the brand's 110 px minimum for the lockup, 28 px for the symbol; the minimized menu shows `symbol`). No web manifest, no maskable icon.

- [ ] **Step 1:** Failing tests. `brand.test.ts`: `every copy's sha256 equals the manifest's`; `generated.ts is what the script writes from the copies` (run the generator in memory, compare); `no file in packages/ui/src outside brand/, logo.tsx, entry-frame.tsx and tokens.css names a --brand- token`. `logo.test.tsx`: `each variant renders its copy's viewBox`; `without label it is aria-hidden, with one it is an img with that name`; `tone on-brand uses the paper cut`; `flip sets the motion-safe class on the last tile only and nothing under reduced motion`; native attributes. `tokens.test.ts`: `--accent equals the ink token in both themes`; `no rule in tokens.css and no class in button.tsx reads data-accent-buttons`. A grep test in `W` (`W/fonts/fonts.test.ts` or beside `eslint.layering.test.ts`): `no file imports fonts/candidates or look-switcher`. Run `pnpm test packages/ui/src/brand packages/ui/src/components/logo.test.tsx`. Expected: FAIL, modules missing.
- [ ] **Step 2:** Copy the files, write the manifest, the generator, `Logo`, the tokens. Run the tests of Step 1. Expected: PASS.
- [ ] **Step 3:** Put the shell on `Logo`; add the three icon files; delete the look switcher, its catalog text, the candidate fonts and their loading, `data-accent-buttons` (in `button.tsx`, its test and the README paragraph; the switcher's raw-colour exception is a comment inside `look-switcher.tsx` and goes with the file); write the four notes. `pnpm lint && pnpm typecheck && pnpm test && pnpm web:build-check`. Expected: PASS; `git grep -n "data-accent-buttons\|look-switcher\|fonts/candidates" -- apps packages docs/decisions` prints only the dated notes (`git grep`: a plain grep would read `apps/web/.next`).
- [ ] **Step 4:** `pnpm build && pnpm visual:update shell`, then `pnpm visual:update gallery data build -g "<the states that show the top bar>"`; every shell image changes once (624). Review image by image for nothing but the mark changing; a second difference in any image stops the task. `git status --porcelain e2e/visual/__screenshots__ | grep -v "^ M"` prints nothing (no image added or removed); the `tv-safety` check of Global Constraints prints nothing.
- [ ] **Step 5:** `pnpm e2e shell-menus shell-navigation shell-palette --project=en --project=de`. Commit, PR; in the same week update "Where the brand is used" in netrics-so/brand's `BRAND.md` (its own PR there; the row for netrics-so/netrics). Allowance: 0 new baselines (existing images change).

---

### Task 3: `EntryFrame`, `PasswordInput`, the field action; the app's entry shell; gallery

**Files:**

- Create: `packages/ui/src/components/entry-frame.tsx`, `entry-frame.test.tsx`, `password-input.tsx`, `password-input.test.tsx`; `W/app/gallery/sections/entry.tsx`, `entry-examples.tsx`; `W/app/gallery/entry-frame/page.tsx`, `entry-frame-demo.tsx`; `e2e/shell-entry.spec.ts`; in the app `W/components/entry/{entry-shell.tsx,entry-block.tsx,use-entry-form.ts}` with tests and `W/app/(entry)/layout.tsx` (a route group that holds no page yet: Tasks 11, 13, 14, 15 and 16 move theirs in)
- Modify: `packages/ui/src/components/field.tsx`, `field.test.tsx`, `W/components/shell/theme-setting.tsx` (+ test), `W/messages/auth/{en,de}.ts`, `W/app/gallery/page.tsx`, gallery catalogs, `e2e/visual/gallery.visual.spec.ts` (`SECTIONS` + `"entry"`, in `WITHOUT_WIDE`; the frame's page as a test of its own with exactly the 12 variants Step 4 lists, not `page-frame`'s `forEachVariant`), `packages/ui/README.md`

**Interfaces:**

- Consumes: Tasks 1 (`homeHref`, `statusHref`), 2 (`Logo`, the brand tokens); `useSignOut`, `getCurrentMe`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type EntryFrameProps = { logo: ReactNode; children: ReactNode; footer?: ReactNode; brand: ReactNode; brandLabel?: string } & NativeAttributes;
  // one <main> (the form pane); from `narrow` (1,020 px) two panes of full window height, no outer margin: the form pane at the start
  // (surface, 34 rem wide, 48 px inline padding, logo slot 40 px from the top, the block 24 rem wide starting at 22 % of the pane's height,
  // the footer at the bottom) and the brand pane (graphite in both themes, aria-hidden unless brandLabel, nothing focusable in it).
  // 720–1,019 px: one column, a 64 px band with the logo, the block 26 rem wide and centred, 96 px below the band, footer at the bottom
  // of the window or after the block; no brand pane in the DOM's sight. Below 720 px: 16 px side padding, the band 56 px, the block full
  // width starting 32 px below it, no fixed footer, scroll-padding so a focused field and the button stay in view.
  // No text of its own. data-slot: entry-frame, entry-frame-form, entry-frame-logo, entry-frame-block, entry-frame-footer, entry-frame-brand
  export type PasswordInputProps = Omit<InputProps, "type" | "autoComplete"> & {
    autoComplete: "current-password" | "new-password" | "off";      // required by type
    revealLabel: string;                                             // the toggle's name in both states; aria-pressed is its state
  };
  // a real <input type="password"> that a password manager fills and saves; the toggle (an IconButton inside the field, after the input
  // in the tab order) shows the text; it is hidden again when the field loses the focus and when its form is submitted
  Field: adds { actionsAfterControl?: boolean }   // `actions` stays at the label row's end to the eye and comes after the control in the DOM and tab order
  // --- the app (W/components/entry/) ---
  // entry-shell.tsx (server)
  export function EntryShell(props: { children: ReactNode; account?: { email: string } | null }): ReactElement;
  // EntryFrame with: logo = Logo horizontal, 132 px wide, a link to homeHref(); brand = Logo board, tone on-brand, flip, at most 60 % of
  // the pane, and the one sentence; footer = ThemeSetting as a compact row and "Status" (statusHref()); with `account` the footer's first
  // line is "Signed in as {email}" and "Sign out" (useSignOut, which asks on unsaved work)
  // W/app/(entry)/layout.tsx: <EntryShell account={me ? { email: me.user.email } : null}> with getCurrentMe()
  // entry-block.tsx
  export function EntryBlock(props: { title: string; description?: ReactNode; banner?: ReactNode; children: ReactNode; links?: ReactNode }): ReactElement;
  // h1 (28 px, 24 px on phones), one sentence, the one Banner slot, the form, one line of quiet links; no border, card or shadow
  // use-entry-form.ts — the behaviour every entry form shares
  export type EntryFailure<F extends string> = { field: F; message: string } | { field?: undefined; message: string };
  export function useEntryForm<F extends string>(options: {
    submit: (data: FormData) => Promise<EntryFailure<F> | null>;   // null: it worked, and submit has navigated
    clearOnFormError?: F;                                          // emptied after a failure that belongs to no field (the password)
  }): { pending: boolean; fieldError(field: F): string | undefined; formError: string | null;
    bannerRef: RefObject<HTMLDivElement | null>; formProps: { onSubmit: FormEventHandler; noValidate: true; "aria-busy": boolean } };
  // pending disables the fields and loads the button; a field failure focuses the control with that `name`; a form failure focuses the
  // Banner (role="alert", tabIndex -1); a submit while pending does nothing; nothing is ever written to localStorage or sessionStorage
  ThemeSetting: adds { variant?: "menu" | "row" }   // row: the three choices as one compact SegmentedControl with a visible label
  ```
- Copy: the brand pane's sentence "Your numbers on the wall, up to date. Nobody has to touch the screen." / "Deine Zahlen an der Wand, immer aktuell. Niemand muss den Bildschirm anfassen."; the footer's "Signed in as {email}" / "Angemeldet als {email}", "Sign out" / "Abmelden", "Status".
- README, "Page patterns": the entry frame (the spec's paragraph, with "at most one `Banner` above the fields", "a finished state replaces the form as a `PageState` at heading level 1", "no menu, no workspace data").

- [ ] **Step 1:** Failing unit tests. `entry-frame.test.tsx`: `renders one main and it holds the logo, the block and the footer`; `the brand pane is aria-hidden and holds no tabbable element`; `with brandLabel the pane is a complementary landmark with that name`; `no heading and no text of its own`; native attributes. `password-input.test.tsx`: `is type password until the toggle is pressed`; `the toggle is named by revealLabel and aria-pressed follows`; `blur hides the text again`; `submitting the surrounding form hides it again`; `autoComplete reaches the input` for each of the three values; `the toggle comes after the input in the tab order`; `a controlled value is never rendered in an attribute other than value`; native attributes reach the input. `field.test.tsx`: `with actionsAfterControl the action is after the control in the DOM and still in the label row's grid area`. In the app: `use-entry-form.test.tsx`: `a field failure focuses that field and sets its error`; `a form failure focuses the Banner, empties clearOnFormError and keeps the other fields`; `a second submit while pending calls submit once`; `nothing is written to either storage` (spies on both). `entry-shell.test.tsx`: `with account the footer names the address and offers Sign out`; `the logo links to /`; `the brand pane's sentence is not the page's description`.
- [ ] **Step 2:** Implement. Gallery section `entry`: `Logo` (each variant on surface, on background and on graphite; the minimum sizes; the flip, still under reduced motion), `PasswordInput` (empty, filled, shown, with error, disabled, with the label-row action "Forgot password?", at 320 px). Gallery page `/gallery/entry-frame`: the app's `EntryShell` and `EntryBlock` around a short form, a long German form with a Banner and two field errors, a finished `PageState`.
- [ ] **Step 3:** `e2e/shell-entry.spec.ts` on the gallery (en, de; `gotoReady`, then `hydrated` on the toggle): `Tab goes Email, Password, its toggle, "Forgot password?", the button`; `at 1,280 px the form pane is 34 rem wide and the title's top does not move when an error appears` (compare `boundingBox().y` before and after); `at 768 px there is one column and no brand pane in view`; `at 320 px nothing overflows sideways and the focused field is in view`; `Chromium offers to fill the password field` is not automated: note it for Task 24's walk. Expected: PASS.
- [ ] **Step 4:** `pnpm build && NETRICS_VISUAL_SECTIONS=entry pnpm visual:update gallery`, then the frame's page (`pnpm visual:update gallery -g entry-frame`); look at each image; `pnpm visual gallery`. Browser check both themes at 375 and 1280 px. Commit, PR. Allowance: 48 baselines (section 36; the frame's page 12: every size and theme in English in Chromium, laptop light in WebKit and Firefox, and the German long form at laptop in Chromium, both themes).

---

### Task 4: Server: address confirmation, the gate

What the library does, read from `node_modules/better-auth/dist/api/` at 1.7.25 (each fact has a test below that fails if an upgrade changes it): `routes/sign-up.mjs` mails whenever `emailVerification.sendOnSignUp` is set and never reads the created user's `emailVerified`; the verification token is a stateless HS256 JWT signed with the auth secret, payload `{ email, userId }`, lifetime `emailVerification.expiresIn` seconds (default 3600), not single-use; `routes/email-verification.mjs` `verifyEmail` (GET `/verify-email`) confirms the account of the token's address, never compares it with the session, and answers `{ status: true, user: null }` both for a fresh confirmation and for an address that was confirmed already; `sendVerificationEmail` (POST `/send-verification-email`) is open without a session; the mail hook is called as `sendVerificationEmail({ user, url, token }, request)`; `api/index.mjs` applies `disabledPaths` and the rate limiter in the router's `onRequest` only, so `auth.api.*` calls from inside the server pass neither.

**Files:**

- Create: `S/auth/closed-paths.ts`, `closed-paths.test.ts`, `S/auth/email-confirmation.ts`, `S/email-confirmation.test.ts`, `D/drizzle/0113_email_confirmation.sql` (`pnpm db:generate`, then hand-edited), `D/src/email-confirmation-migration.test.ts`
- Modify: `S/auth/index.ts`, `S/link-lifetimes.ts`, `S/app.ts` (setup status), `S/routes/session.ts`, `S/routes/workspaces.ts`, `S/routes/invitations.ts`, `S/mail/mailer.ts`, `render.ts`, `mail/messages/{en,de}.ts` and their tests, `D/src/schema.ts`, `D/src/invitations.ts`, `D/src/index.ts`, `packages/contracts/src/index.ts`, `index.test.ts`, `packages/contracts/openapi.json`, `S/auth.test.ts`, `invitations.test.ts`, `bootstrap.test.ts`, `setup.test.ts` and every server test whose instance uses a delivering mailer and creates a workspace (`grep -ln "delivers: true" apps/server/src`), `S/openapi-generate.ts`, `S/lost-connection.test.ts`, `S/http-hardening.test.ts` (their fake `AuthService`s), `.github/workflows/ci.yml` (the required check `selfhost` compares the setup status byte for byte: its expected string becomes `{"setupRequired":true,"signup":"closed","emailConfirmation":"off"}`, the keys in the schema's order; the Compose install sets no `SMTP_URL`), `deploy/compose/README.md` (beside `SMTP_URL`), `docs/milestones/18-web-ui-redesign.md` (one line under "Contracts, schema and the merge to `main`")

**Interfaces:**

- Consumes: Task 1. File a new issue for the gate under milestone 18 and close it with Task 5; #974 is neither closed nor shortened.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // S/link-lifetimes.ts
  export const VERIFICATION_TTL_SECONDS = 24 * 60 * 60;
  // S/auth/closed-paths.ts — pure
  export const CLOSED_AUTH_PATHS = ["/send-verification-email", "/verify-email", "/change-email"] as const;
  export function isClosedAuthPath(pathname: string): boolean;
  // true when the path below /api/auth is one of the three or lies under one, after: percent-decoding (a path that does not decode is
  // closed), lower-casing, collapsing repeated slashes, dropping a trailing slash
  // S/auth/index.ts
  export interface SessionIdentity { /* … */ emailConfirmed: boolean }   // session.user.emailVerified === true, from the session the library loads
  export type ConfirmEmailResult = { confirmedEmail: string; session: "same" | "other" | "none" };
  export interface AuthService {
    handle(request, reply): Promise<void>;                               // a closed path: reply.callNotFound() before the library sees the request
    getSessionIdentity(headers): Promise<SessionIdentity | null>;
    readonly emailConfirmation: "required" | "off";                      // "required" exactly when mailer.delivers
    confirmEmail(token: string, headers: FastifyRequest["headers"]): Promise<ConfirmEmailResult | null>;   // null: the one failure
  }
  // S/auth/email-confirmation.ts
  export function confirmEmailUrl(webOrigin: string, token: string): string;   // new URL("/confirm-email", webOrigin) with ?token=
  // S/routes/session.ts
  export function requireConfirmedEmail(authService: AuthService, request: FastifyRequest, reply: FastifyReply): boolean;
  // false after it answered 403 { error: "email_not_confirmed" }; called after the session check and before the body is parsed
  // D/src/invitations.ts
  export async function acceptInvitationConfirming(db: Database, tokenHash: string, user: { userId: string; authUserId: string }): Promise<string>;
  // one transaction: previewInvitation, acceptInvitation, and for delivery "email": update auth."user" set email_verified = true
  // where id = authUserId and email_verified = false. Throws AcceptInvitationFailure as acceptInvitation does; nothing is written then.
  // packages/contracts
  setupStatusResponseSchema: + emailConfirmation: z.enum(["required", "off"]).default("off")
  meResponseSchema.user:     + emailConfirmed: z.boolean().default(true)
  export const confirmEmailRequestSchema = z.object({ token: z.string().min(1).max(4096) });
  export const confirmEmailResponseSchema = z.object({ confirmedEmail: z.string().min(1), session: z.enum(["same", "other", "none"]) });
  ```
- **Routes.**

  | Method, path                                                                      | Auth                                                                  | Request     | Answer                                                                              | Errors                                                                                                                                                                                                                                     |
  | --------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `POST /v1/email-confirmation`                                                     | public (the token is the credential; `public: true` in `routeSchema`) | `{ token }` | 200 `{ confirmedEmail, session }`, `Cache-Control: no-store`                        | 400 `confirmation_link_invalid` for a body that does not parse, a forged, truncated, expired or unknown token, a token whose user or address no longer matches, and an address that is confirmed already: one status, one body, no address |
  | `POST /v1/workspaces` (exists)                                                    | session                                                               | unchanged   | unchanged                                                                           | + 403 `email_not_confirmed`                                                                                                                                                                                                                |
  | `POST /v1/bootstrap` (exists)                                                     | session                                                               | unchanged   | unchanged                                                                           | + 403 `email_not_confirmed`                                                                                                                                                                                                                |
  | `POST /v1/invitations/:token/accept` (exists)                                     | session                                                               | unchanged   | unchanged; an emailed invitation also confirms the account                          | unchanged                                                                                                                                                                                                                                  |
  | `GET /v1/setup-status` (exists)                                                   | public                                                                | –           | + `emailConfirmation`                                                               | –                                                                                                                                                                                                                                          |
  | `GET`, `PATCH /v1/me` (exist)                                                     | session                                                               | unchanged   | + `user.emailConfirmed` (from the identity)                                         | –                                                                                                                                                                                                                                          |
  | `GET`, `POST /api/auth/send-verification-email`, `/verify-email`, `/change-email` | –                                                                     | anything    | 404, the body of an unknown route, whatever the method, session or address; no mail | –                                                                                                                                                                                                                                          |

- **`confirmEmail`**, in this order: (1) read the token's payload without trusting it (the middle segment, base64url JSON, `email` and `userId` strings; anything else: `null`); (2) read `auth."user"` by that id and address; no row or `email_verified` already true: `null`; (3) `auth.api.verifyEmail({ query: { token }, headers: new Headers() })` (the library checks signature, expiry and the user; it gets no cookie, so it can touch no session; a thrown `APIError`: `null`); (4) `auth.api.getSession` with the request's headers decides `session`: `same` when its user id is the confirmed one, `other` when it is another, `none` without one. Nothing in the answer before step 3 succeeded depends on step 2's row, so a forged token learns nothing. `emailVerification.autoSignInAfterVerification` stays unset.
- **Library options** (`betterAuth({ … })`): `emailVerification.sendOnSignUp: mailer.delivers`, `emailVerification.expiresIn: VERIFICATION_TTL_SECONDS`, `disabledPaths: [...CLOSED_AUTH_PATHS]` (a second lock behind the bridge), `user.changeEmail` left unset, `emailAndPassword.requireEmailVerification` stays `false` with its comment rewritten (the gate is on workspaces; #27 is what this replaces). **Named requirement:** the `sendVerificationEmail` hook returns without sending when `user.emailVerified` is true, and builds the link with `confirmEmailUrl(config.webOrigin, token)`; the `url` the library hands it is never mailed or logged.
- **The mail:** `verification` gains `expiry` ("The link works for {hours, plural, one {# hour} other {# hours}}." / "Der Link gilt {hours, plural, one {# Stunde} other {# Stunden}}."), rendered with 24; `action` becomes "Confirm address" / "Adresse bestätigen".
- **Migration `0113`**, forward-only: `CREATE TABLE "email_confirmation_sends"` (`id` uuid primary key default `gen_random_uuid()`, `user_id` uuid not null references `users` on delete cascade, `kind` text not null with a check `in ('send','change')`, `client_address` text not null, `created_at` timestamptz not null default `now()`; indexes on (`user_id`, `created_at`) and (`client_address`, `created_at`); an installation-level table like `installation_setup`: no `workspace_id`, `REVOKE UPDATE, TRUNCATE ON "email_confirmation_sends" FROM netrics_app`, as `0007_installation_setup.sql` does: default privileges grant everything); then `SET LOCAL lock_timeout = '5s'`, `UPDATE auth."user" SET email_verified = true WHERE email_verified = false`, `SET LOCAL lock_timeout TO DEFAULT`. Task 5 owns every read and write of the table.
- Deploy note (milestone, and the PR): migration `0113` runs with the API's release; with the contract's defaults neither order of the two deploys opens anything; an installation whose `SMTP_URL` is set but wrong gates new accounts that can get no mail, and the operator's way out is to fix or unset `SMTP_URL` (also in `deploy/compose/README.md`).

- [ ] **Step 1:** Failing migration test, `D/src/email-confirmation-migration.test.ts`, with `createTestDatabase({ upTo: "0112_failed_syncs" })` as `project-archive-migration.test.ts` does: insert three `auth."user"` rows (two unconfirmed, one confirmed), their `users` rows and one `auth.session`; apply the rest; assert `every auth user is confirmed`, `the session row is unchanged`, `email_confirmation_sends exists, is empty, and netrics_app can insert, select and delete a row but not update one`, `deleting the users row deletes its sends`. Run `pnpm test packages/database/src/email-confirmation-migration.test.ts`. Expected: FAIL, the table does not exist.
- [ ] **Step 2:** Schema, `pnpm db:generate`, hand-edit the SQL to the order above. Run the test. Expected: PASS. `pnpm test packages/database/src/migration-lock-timeout.test.ts` still passes.
- [ ] **Step 3:** Failing unit and contract tests. `closed-paths.test.ts`: each of the three paths, with a trailing slash, with `//`, in upper case, percent-encoded (`/api/auth/%76erify-email`), with a sub-path, and `%zz` are closed; `/api/auth/sign-in/email`, `/api/auth/get-session`, `/api/auth/verify-emailx` are open (Review Focus 1). `packages/contracts/src/index.test.ts`: `a setup status without emailConfirmation parses as "off"`; `a me answer without emailConfirmed parses as true` (Review Focus 2).
- [ ] **Step 4:** Failing server tests, `S/email-confirmation.test.ts`, an instance per mailer kind (the capturing mailer of `auth.test.ts` with `delivers: true`, one with `delivers: false`), a log sink that keeps every line:
  - `the setup status says "required" with a delivering mailer and "off" without`.
  - `sign-up sends one mail when the gate applies and none without mail`; `the mailed link is <WEB_ORIGIN>/confirm-email?token=… and holds no API address` (assert the URL's origin and path, and that it does not contain the API's origin).
  - `no mail for an account marked confirmed at creation: an emailed invitation; first setup` (two cases; Review Focus 2; each fails on the library's behaviour without the hook's check).
  - `the three library routes answer the same 404, signed out and signed in, GET and POST, for an unknown, an unconfirmed and a confirmed address, and no mail is sent` (compare status and body with `GET /v1/nope`: the bridge refuses through Fastify's not-found handler, `{"error":"not_found"}`, the answer `servesAuthFlow` gives without the proxy secret; an unknown path below `/api/auth` is answered by the library with an empty body and is not the comparison; Review Focus 1; fails on today's code, where the signed-out resend mails).
  - `an unconfirmed session gets 403 email_not_confirmed on POST /v1/workspaces and on POST /v1/bootstrap, and no workspace exists afterwards`; `after confirming, both succeed`; `with a mailer that does not deliver the same session is allowed`; `the refusal comes before the body is parsed` (an empty body still answers 403, not 400).
  - `GET /v1/me says emailConfirmed false, then true`; `signing in, PATCH /v1/me, sign-out and change-password stay open for an unconfirmed session`.
  - `confirm sets the flag for the token's account and creates or changes no session` (count `auth.session` rows before and after; no `set-cookie` in the answer); `session is "same", "other" and "none" for the three callers`; `confirm with B's session confirms A and leaves B's own flag false` (Review Focus 1); `a forged signature, a truncated token, an empty body, a token of another secret and a second use of a good token all answer 400 confirmation_link_invalid with the same body, and none names an address`; `a token older than 24 hours is refused` (`vi.useFakeTimers({ toFake: ["Date"] })` and `vi.setSystemTime(…)` past `VERIFICATION_TTL_SECONDS`: faking timers too would hang the database driver and `app.inject`) `and one of 23 hours is accepted`; `the answer carries Cache-Control: no-store`.
  - `accepting an emailed invitation confirms an unconfirmed account; a link-delivered one does not; a failed accept (410) changes nothing`.
  - `no log line of the whole suite holds a token, the string "confirm-email?token=" or "verify-email?token="` (Review Focus 5).
    Run `pnpm test apps/server/src/email-confirmation.test.ts`. Expected: FAIL.
- [ ] **Step 5:** Implement: the bridge's refusal, the options, the hook, `confirmEmail`, the identity's flag, the gate on the two routes, the accept, the setup status, the contract, the mail text. Every fake `AuthService` gains the two members: `lost-connection.test.ts`, `http-hardening.test.ts` and `openapi-generate.ts` (not a test). Every test that compares the whole setup status (`setup.test.ts` `toEqual`, and any other `pnpm test` names) gains `emailConfirmation`; the comparisons stay whole. The cases of `auth.test.ts` that follow the library's own verification link are rewritten onto `POST /v1/email-confirmation` (the link they read is now the web app's). Existing suites whose instance delivers mail and then creates a workspace confirm their account first through a helper in `S/test-helpers.ts` (`confirmTestUser(db, email)`, one SQL update), never by switching the mailer off.
- [ ] **Step 6:** The `selfhost` job's expected string in `ci.yml`. `pnpm test apps/server packages/database packages/contracts`, `pnpm openapi && pnpm openapi:check` (the diff holds the three schema changes and the one route, nothing else), `pnpm test apps/server/src/cross-workspace.test.ts` (PASS, untouched). `pnpm e2e sign-in-journey invitation-journey first-run-journey --project=en` (the default stack has no mail: PASS unchanged). Commit, PR with the deploy note. Allowance: 0 baselines.

---

### Task 5: Server: resend and change, one budget

**Files:**

- Create: `S/auth/email-budget.ts`, `D/src/email-confirmation.ts`, `D/src/email-confirmation.test.ts`, `S/email-resend-change.test.ts`
- Modify: `S/auth/index.ts`, `S/routes/session.ts`, `D/src/index.ts`, `packages/contracts/src/index.ts`, `openapi.json`, `S/openapi-generate.ts`, `S/lost-connection.test.ts`, `S/http-hardening.test.ts` (their fake `AuthService`s gain `sendConfirmation`), `docs/milestones/18-web-ui-redesign.md` (the web catalog `W/messages/api-errors/` gets the new codes in Task 12, with the pages that show them)

**Interfaces:**

- Consumes: Task 4 (`AuthService.emailConfirmation`, `SessionIdentity.emailConfirmed`, the table of `0113`, `confirmEmailUrl`, the mail hook).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // S/auth/email-budget.ts
  export const EMAIL_SEND_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 } as const;          // per account AND per client address
  export const EMAIL_CHANGE_LIMIT = { max: 3, windowMs: 24 * 60 * 60 * 1000 } as const;   // per account
  export const EMAIL_SENDS_KEPT_MS = 24 * 60 * 60 * 1000;
  // D/src/email-confirmation.ts
  export type EmailSendRefusal = "email_send_limit" | "email_change_limit";
  export async function takeEmailSend(db: Database, input: { userId: string; kind: "send" | "change"; clientAddress: string; now: Date;
    sendLimit: { max: number; windowMs: number }; changeLimit: { max: number; windowMs: number }; keepMs: number }): Promise<EmailSendRefusal | null>;
  // one transaction under pg_advisory_xact_lock on the user id: delete rows older than keepMs; refuse with email_send_limit when rows of
  // ANY kind in the send window number max or more for this user, or for this client address; for kind "change" refuse with
  // email_change_limit when "change" rows of this user in the change window number max or more (checked first); else insert the row
  export async function recordEmailSend(db: Database, input: { userId: string; clientAddress: string; now: Date }): Promise<void>;   // sign-up's own mail: kind "send", never refuses
  export type EmailChangeOutcome = "changed" | "unusable" | "confirmed";
  export async function changeUnconfirmedEmail(db: Database, input: { userId: string; authUserId: string; email: string }): Promise<EmailChangeOutcome>;
  // one transaction: update auth."user" set email = $new, updated_at = now() where id = $authUserId and email_verified = false
  // (no row: "confirmed"); update users set email = $new where id = $userId; insertInstallationAuditEvent("auth.email_changed",
  // actor and target the user, metadata { from, to }). A unique violation on either table rolls everything back: "unusable".
  // S/auth/index.ts
  export interface AuthService { /* … */ sendConfirmation(headers: FastifyRequest["headers"]): Promise<"sent" | "already_confirmed"> }
  // the session's own address through auth.api.sendVerificationEmail({ body: { email: <the session's> }, headers }); the mail hook of
  // Task 4 builds the link. A mailer failure is thrown to the route.
  // packages/contracts
  export const changeEmailRequestSchema = z.object({ email: z.string().max(320) });   // shape only; "is it an address" is the route's, so every bad one gets email_unusable
  ```
- **Routes.**

  | Method, path                     | Auth    | Request                    | Answer                                                                         | Errors, in the order they are checked                                                                                                                                                                                                                                                                                                                                                                                         |
  | -------------------------------- | ------- | -------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `POST /v1/me/email-confirmation` | session | no body; a body is ignored | 204, also for a confirmed account and with the gate off (nothing is sent then) | 401 `unauthorized`; 429 `email_send_limit`; 502 `email_delivery_failed` (the mailer threw; the send still counts)                                                                                                                                                                                                                                                                                                             |
  | `PATCH /v1/me/email`             | session | `{ email }`                | 200 the `/v1/me` answer, holding the address the server now holds              | 401 `unauthorized`; 403 `email_confirmation_off` (the gate is off: the route exists for the step only); 403 `email_already_confirmed`, before anything else runs; 400 `email_unusable` (not an address, the account's own address, or one that has an account in either table: one code, one body); 429 `email_change_limit`, `email_send_limit`; 502 `email_delivery_failed` (the address is changed; the mail to it failed) |

- **Order inside the change**, fixed because it is what makes the limits hold: session; gate; confirmed; the address parses (lower-cased, trimmed) and differs from the current one; `takeEmailSend(kind: "change")` — every attempt that reaches this line counts, also one that is then refused as taken, so an account learns whether an address has an account at most 3 times in 24 hours; `changeUnconfirmedEmail`; `sendConfirmation`. The resend: session; confirmed or gate off answers 204 without counting; `takeEmailSend(kind: "send")`; `sendConfirmation`.
- The sign-up hook (`databaseHooks.user.create.after`): when the gate applies and the new user is not confirmed, `recordEmailSend` with the client address the bridge set (`CLIENT_IP_HEADER`), so sign-up's mail is the first of the five. The client address of the two routes is `request.clientIp`, never a header the client controls.
- `getSessionIdentity`'s repair stays the second line and is extended (today it only provisions a missing domain user): when the login record's address and the domain user's differ it logs a warning with the two ids (no address) and keeps answering with the domain user's address.
- The audit action `auth.email_changed` joins whatever list or type the audit actions have (`pnpm typecheck` names it).
- **The budget in tests: distinct client addresses, never a switch.** The budget has no off switch and no test-only path; `NETRICS_AUTH_RATE_LIMIT` (the library's limiter) does not touch it. The server suite does what `auth.rate-limit.test.ts` does: every request is `app.inject({ remoteAddress })`, and a helper in the test file hands each case its own address (`nextClientAddress()`: `198.51.100.1`, `.2`, … from a counter), so cases never share a client address; the per-address cases pass one address on purpose. The journeys get theirs from Task 7's stack (a fresh client address per test through the stack's own proxy settings).

- [ ] **Step 1:** Failing database tests, `D/src/email-confirmation.test.ts`: `five sends pass and the sixth is email_send_limit`; `the sixth is refused for the same account from a new client address, and for a new account from the same client address` (Review Focus 3); `a send 15 minutes and one second after the first passes`; `the fourth change in 24 hours is email_change_limit, checked before the send limit`; `a change counts against the send limit`; `rows older than 24 hours are deleted on the next write`; `two takeEmailSend calls at the same instant with one send left: one passes, one is refused` (`Promise.all` on two connections; Review Focus 3); `changeUnconfirmedEmail writes both rows and the audit event`; `a refused second write leaves both rows on the old address and writes no event` (seed a `users` row that holds the target address and has no login record of that address, so the first write succeeds and the second violates; Review Focus 3); `an address that another login record holds is "unusable" and nothing changes`; `a confirmed account is "confirmed" and nothing changes`. Run `pnpm test packages/database/src/email-confirmation.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 2:** Implement the three functions. Run. Expected: PASS, and ten repeated runs of the parallel case pass (`pnpm test packages/database/src/email-confirmation.test.ts -t "same instant" --repeat 10` or a loop).
- [ ] **Step 3:** Failing server tests, `S/email-resend-change.test.ts` (capturing mailer, log sink; each case signs up and calls with its own `remoteAddress` from `nextClientAddress()`, except the cases about one client address; a last case, `twelve accounts signed up from twelve addresses can each resend once`, pins that the suite's own order cannot exhaust a budget):
  - Resend: `signed out: 401, one body whatever is sent, no mail`; `signed in: one mail to the session's address`; `a body that names another address is ignored: the mail goes to the session's address and to no other` (Review Focus 1); `a confirmed account gets the same 204 and no mail`; `with the gate off: 204 and no mail`; `the sixth send in 15 minutes is 429 email_send_limit and sends nothing`; `sign-up's own mail counts: four resends pass, the fifth is 429`; `a mailer that throws answers 502 email_delivery_failed`.
  - Change: `signed out: 401`; `gate off: 403 email_confirmation_off and nothing is written`; `a confirmed account: 403 email_already_confirmed, both rows unchanged, no send row written` (the refusal is before any write); `an unconfirmed account: 200 with the new address, both rows hold it, one mail to the new address and none to the old, the audit event exists with from and to`; `"not-an-address", "", the account's own address and another account's address all answer 400 email_unusable with the same body and change nothing`; `an attempt refused as taken still counts: after three of them a valid change is 429 email_change_limit`; `a change draws on the send budget`; `an invitation for the new address matches the session afterwards` (create one for the new address, accept it with the same session: 200); `the old address's link no longer confirms anything after the change` (400 `confirmation_link_invalid`); `a change after the account was confirmed in between writes nothing` (confirm through `POST /v1/email-confirmation`, then PATCH with the same cookie: 403; Review Focus 3).
  - `no log line of the whole suite holds a token or "confirm-email?token="`; the warning of the repair holds ids and no address (Review Focus 5).
    Run. Expected: FAIL.
- [ ] **Step 4:** Implement the two routes, `sendConfirmation`, the hook's `recordEmailSend`, the repair's warning, the contract. `pnpm test apps/server packages/database`, `pnpm openapi && pnpm openapi:check` (two routes and one request schema added). `pnpm test apps/server/src/auth.rate-limit.test.ts` unchanged and green. Milestone line: the two routes, their limits, "no deploy order needed". Commit, PR (closes the gate's issue). Allowance: 0 baselines.

---

### Task 6: Server: terms acceptance

**Files:**

- Create: `S/auth/terms.ts`, `terms.test.ts`, `S/terms-acceptance.test.ts`, `D/drizzle/0114_terms_acceptance.sql`, `D/src/terms-acceptance-migration.test.ts`
- Modify: `S/env.ts`, `env.test.ts`, `S/auth/index.ts`, `S/app.ts`, `S/setup.test.ts` (its two `toEqual` on the whole setup status gain `terms: null`), `.github/workflows/ci.yml` (`selfhost`'s expected string gains `,"terms":null`; the comparison stays byte for byte), `D/src/schema.ts`, `D/src/users.ts`, `packages/contracts/src/index.ts`, `index.test.ts`, `openapi.json`, `W/lib/auth-errors.ts`, `auth-errors.test.ts`, `W/messages/auth/{en,de}.ts` (`authErrors.termsNotAccepted`), `deploy/compose/README.md`, `deploy/compose/compose.yml` (the two values passed through, unset by default), `deploy-compose.test.ts` if it lists the values, `docs/milestones/18-web-ui-redesign.md`

**Interfaces:**

- Consumes: Task 5 (it edits `S/auth/index.ts` and the setup status after 4 and 5; nothing of theirs is called). File a new issue for terms acceptance under milestone 18.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // packages/contracts
  export const TERMS_ACCEPTED_HEADER = "x-netrics-terms-accepted";
  export const termsSchema = z.object({ termsUrl: z.url(), privacyUrl: z.url() });
  export type Terms = z.infer<typeof termsSchema>;
  export function termsAcceptedValue(terms: Terms): string;        // `${termsUrl} ${privacyUrl}`: the two addresses, in this order, one space between
  setupStatusResponseSchema: + terms: termsSchema.nullable().default(null)
  // S/env.ts: NETRICS_TERMS_URL, NETRICS_PRIVACY_URL — optional https URLs of at most 2,048 characters without a space; one without the
  // other fails the environment check with a message naming both; Config gains terms: Terms | null
  // S/auth/terms.ts — pure
  export function termsAccepted(terms: Terms, header: string | null | undefined): boolean;   // exactly termsAcceptedValue(terms): no trimming, no reordering, no case folding
  // D/src/users.ts
  // Superseded in Task 6's fix round: provisionDomainUser takes NO terms argument. It reads the acceptance from the login
  // record (auth."user".terms_accepted_at, terms_url, privacy_url, written in the same insert that creates it) and copies it.
  provisionDomainUser(db, input: { authUserId: string; email: string; name?: string | null; locale?: string | null })
  // W/lib/auth-errors.ts: case "TERMS_NOT_ACCEPTED": return t("termsNotAccepted")
  ```
- **The check** sits in `databaseHooks.user.create.before`, the hook every account creation passes. With `config.terms` set: an account made through a valid invitation and one made through open sign-up must carry `x-netrics-terms-accepted` equal to `termsAcceptedValue(config.terms)`, else `throw new APIError("BAD_REQUEST", { message: "The terms were not accepted.", code: "TERMS_NOT_ACCEPTED" })` and no user is created. Exempt is only the account whose creation consumed the setup token (closed sign-up, no account yet): the exemption is decided by that branch having run, never by the presence of the setup-token header. With `config.terms` null nothing is asked, read or stored.
- **What is stored** (as built, after Task 6's fix round; this replaces the plan's `create.after` hand-over): `terms_accepted_at` (the server's time), `terms_url`, `privacy_url` (the configured addresses, which the header was proven equal to) are written on the login record `auth."user"` in the same insert that creates it (the library's `additionalFields`, refused in a sign-up or update body); `provisionDomainUser` copies them to `users` and writes the installation audit event `terms.accepted` (actor and target the user, metadata the two addresses), on whichever path provisions the domain user. Migration `0114` therefore adds the three columns to both tables. `/v1/me` does not expose them.
- **Migration `0114`**: `SET LOCAL lock_timeout = '5s'`; three nullable columns on `users` (`terms_accepted_at` timestamptz, `terms_url` text, `privacy_url` text), and since Task 6's fix round the same three on `auth."user"`; no backfill; timeout reset.
- Copy: `authErrors.termsNotAccepted`: "The terms changed while this page was open. Read them again and tick the box." / "Die Bedingungen haben sich geändert, während diese Seite offen war. Lies sie noch einmal und setze den Haken."
- Deploy note: migration `0114` runs with the API's release; the hosted service sets the two addresses only after the new web app is live (no sign-up is refused for a box the page cannot show yet); self-hosters set nothing by default and see no box; publish legal texts under addresses that change with the text (the stored addresses are what tells versions apart).

- [ ] **Step 1:** Failing tests. `terms-acceptance-migration.test.ts` (`upTo` the migration before `0114`): `existing users keep their rows and the three columns are null`. `env.test.ts`: `both values set parse`; `one without the other fails and the message names both`; `an http address fails`. `terms.test.ts` (Review Focus 5): `the exact value passes`; `missing, empty, one address, the two swapped, a trailing space, older addresses, the same addresses in another case` each fail. `contracts`: `a setup status without terms parses as null`; `termsAcceptedValue joins with one space`. `auth-errors.test.ts`: the new code in both languages.
- [ ] **Step 2:** Failing server tests, `S/terms-acceptance.test.ts`, instances with and without the two values: `sign-up without the header, with one address and with other addresses is 400 TERMS_NOT_ACCEPTED and no auth user and no users row exists afterwards`; `with the right header the three columns are written and the audit event exists`; `the invitation's sign-up is checked the same way (closed and open sign-up)`; `first setup is exempt and stores nulls`; `a setup-token header on an open installation does not exempt: 400 without the terms header` (Review Focus 5); `with no addresses configured nothing is asked and the columns stay null, with or without a header`; `the setup status holds the two addresses, or null`; `GET /v1/me holds no terms field`.
- [ ] **Step 3:** Implement. `pnpm test apps/server packages/database packages/contracts apps/web/src/lib/auth-errors.test.ts`, `pnpm openapi && pnpm openapi:check`, `pnpm web:build-check` (the web build does not differ with the two values set). Docs and milestone lines. Commit, PR (closes the terms issue). Allowance: 0 baselines.

---

### Task 7: Journeys with mail: the sink, the `mail` project, the `admin` suite's stack

**Files:**

- Create: `e2e/support/mail-sink.ts` (a process, as `custom-api-fixture.ts` is), `mail-sink.test.ts`, `e2e/support/mail.ts`, `e2e/support/stack.ts`, `e2e/support/client-address.ts`, `e2e/mail/fixtures.ts`, `playwright.mail.config.ts`, `e2e/mail/reset-link-journey.spec.ts`, `e2e/mail/emailed-invitation-journey.spec.ts`
- Modify: `playwright.config.ts` (`testIgnore` + `"mail/**"`), `playwright.visual.config.ts`, `e2e/visual/suite.ts`, `suite.test.ts`, `scripts/visual.sh`, `e2e/visual/admin-seed.ts`, `package.json` (`"e2e:mail": "playwright test --config playwright.mail.config.ts"`), `.github/workflows/ci.yml` (one job `e2e-mail`, named `e2e (mail)`; the required check `e2e` becomes `needs: [e2e-shard, e2e-mail]` and its step tests both results, `needs.e2e-shard.result` and `needs.e2e-mail.result`, each against `success`: with `if: always()` a job that is only listed would leave `e2e` green when it failed), `CLAUDE.md` (two sentences: `pnpm e2e:mail`; the `admin` suite's own stack), `e2e/support/origin.ts` (ports)

**Interfaces:**

- Consumes: Task 1. Works whether or not Tasks 4 to 6 are merged (an API without them ignores the extra values and confirms nothing).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // e2e/support/mail-sink.ts: an SMTP server on node:net bound to 127.0.0.1 only (EHLO, MAIL FROM, RCPT TO, DATA, RSET, QUIT; no TLS, no
  // auth), mails kept in memory; an HTTP side on 127.0.0.1: GET /health, GET /mails?to=<address> → [{ to, subject, text }] oldest first,
  // DELETE /mails. No dependency is added; nothing leaves the machine.
  // e2e/support/stack.ts
  export const MAIL_ENV: Record<string, string>;     // SMTP_URL=smtp://127.0.0.1:<port>, MAIL_FROM="netrics <no-reply@example.org>"
  export const TERMS: { termsUrl: string; privacyUrl: string };   // https://example.org/terms, https://example.org/privacy
  export const TERMS_ENV: Record<string, string>;    // NETRICS_TERMS_URL, NETRICS_PRIVACY_URL
  export const TERMS_HEADERS: Record<string, string>;// { "x-netrics-terms-accepted": `${termsUrl} ${privacyUrl}` }, written out here: the
                                                     // file imports nothing from Task 6, so this task does not wait for it
  // e2e/support/mail.ts
  export async function waitForMail(to: string, options?: { subject?: RegExp; after?: number }): Promise<{ subject: string; text: string; link: string }>;
  // polls the sink; `link` is the first URL of the text whose origin is the web app's; `after`: skip that many earlier mails to the address
  export async function mailCount(to: string): Promise<number>;
  export async function confirmInDatabase(email: string): Promise<void>;   // update auth."user" set email_verified = true, through e2e/support/owner-db.ts
  // e2e/support/client-address.ts
  export const CLIENT_ADDRESS_HEADER = "x-real-ip";
  export function freshClientAddress(): string;      // a random address in 2001:db8::/32 (the documentation range): journeys only, never a visual seed
  // e2e/mail/fixtures.ts
  export const test: typeof base;                    // every test's context sends CLIENT_ADDRESS_HEADER: freshClientAddress() (extraHTTPHeaders); the mail journeys import test from here
  // e2e/visual/suite.ts: suiteSpecs(undefined) no longer includes admin.visual.spec.ts
  ```
- `playwright.mail.config.ts`: `testDir: "e2e/mail"`, one project `mail` (Desktop Chrome, `en-US`), its own web and API ports, the default config's servers with `MAIL_ENV` added to the API's, plus the sink; never reuses a running server. Task 15 adds `TERMS_ENV`. **A client address per test, through the product's own proxy settings:** the web server is started with `NETRICS_CLIENT_IP_HEADER=x-real-ip` (the documented setting for a platform whose proxy states the client address in one header) and the API with `NETRICS_TRUSTED_PROXIES=loopback` (it believes the web server's hop, as behind any proxy); the test's browser plays the proxy and sends the header. So each test is one client address to the API (`request.clientIp`), the budget of Task 5 is exercised as in production, and no test shares or resets a budget. No production code changes for this. The default stack and the `admin` visual stack do not set the two values.
- `playwright.visual.config.ts`: with `NETRICS_VISUAL_SUITE=admin` the API gets `MAIL_ENV` and `TERMS_ENV` and the sink is started; every other suite keeps today's stack. `scripts/visual.sh`: a first filter argument `admin` sets `NETRICS_VISUAL_SUITE=admin`; with no suite and no filter it runs the default stack's specs, then `admin`, and fails if either does.
- `admin-seed.ts` from now on: signs up with `TERMS_HEADERS`, and `account: "confirmed"` (the default) calls `confirmInDatabase` before it creates the workspace; `account: "unconfirmed"` returns a signed-in account without a workspace. Its members are rows (Task 1), so nothing else changes on a stack that sends mail; the open invitation is mailed to the sink and nobody reads it.

- [ ] **Step 1:** Failing tests. `mail-sink.test.ts` (vitest; starts the sink on free ports): `a mail sent through the server's mailer (createSmtpMailer from apps/server/src/mail/mailer.ts, which resolves nodemailer from its own package: the root has none) is listed for its recipient with subject and text`; `it listens on 127.0.0.1 only` (the server's `address().address`); `DELETE empties it`; `two mails to one address come back oldest first`. `suite.test.ts`: `unset ignores admin.visual.spec.ts`.
- [ ] **Step 2:** Implement the sink, the helpers, the config, the script, CI.
- [ ] **Step 3:** The two journeys against today's pages (the first task's rule: what exists is written before it is rebuilt). `reset-link-journey`: `the mailed link opens /reset-password with a token; a new password is set; the old session in a second context is signed out; the old password no longer signs in`. `emailed-invitation-journey`: `with mail the admin sees no link after inviting; the mailed link creates the account and lands in the workspace`. Both invite through `inviteMember` (`e2e/support/team.ts`) and import `test` from `e2e/mail/fixtures.ts`. A third test, `a context without the client-address header still signs in` (the stack must not depend on the header being there; that the header reaches the API as the client address is pinned by Task 12's budget journeys, the first thing that can observe it). If Task 4 is merged, also `the invited account is confirmed: GET /v1/me says emailConfirmed true and no confirmation mail arrived` (`mailCount` stays at one). Run `pnpm build && pnpm e2e:mail` three times. Expected: PASS.
- [ ] **Step 4:** `pnpm e2e --project=en --shard=1/3` (the default stack is untouched), `pnpm visual admin` (the seed test passes on the mail stack), `pnpm visual` (both stacks). `git status --porcelain e2e/visual/__screenshots__` prints nothing. Commit, PR. Allowance: 0 baselines.

---

### Task 8: #1307: `DataTable` row-action column

**Files:**

- Modify: `packages/ui/src/components/data-table.tsx`, `data-table-parts.tsx`, `data-table.test.tsx`, `W/app/gallery/sections/tables-examples.tsx`, gallery catalogs, `e2e/shell-table.spec.ts`, `packages/ui/README.md`

**Interfaces:**

- Consumes: Task 1; `PageActionProps` (stage 3).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // one more column kind beside the existing ones
  { kind: "action"; id: string; label: string /* visually hidden; a column's name is its `label` (prop-naming.test.ts bans `header`) */; rowAction: (row: Row) => PageActionProps | null }
  // one visible small Button per row at the row's end, before the menu column; null: an empty cell. disabled + disabledReason as
  // everywhere. On phones the button keeps its visible size and gets the 44 px tap area (phoneTarget="area"); on a stacked row it is
  // the second line's end. The column's width is its widest label (measured like the status column's); never sortable; at most one
  // action column per table (a second is a type error or a thrown error in development).
  ```

- [ ] **Step 1:** Failing unit tests: `an action column renders one button per row named by its label`; `null renders no button and keeps the cell`; `disabled with a reason describes the button and it stays a tab stop`; `the action comes after the row link and before the menu in the tab order`; `a stacked row puts it at the second line's end`; `two action columns throw in development`; native attributes of the action reach its button.
- [ ] **Step 2:** `shell-table.spec.ts`: `at 375 px the row action is hit at 44 px and does not overlap the menu's tap area`; `Enter on the action runs it and not the row link`. Expected: FAIL. Implement; gallery tables section: an action alone, with a menu, disabled with a reason, on a phone.
- [ ] **Step 3:** `pnpm visual:update gallery -g tables` (the section is retaken; no image is added: `git status --porcelain e2e/visual/__screenshots__ | grep -v "^ M"` prints nothing), `pnpm visual gallery`, `pnpm e2e shell-table --project=en --project=de`. README: the column kind, and that the Templates index may take it later (not in this stage). Commit, PR (`Closes #1307`). Allowance: 0 new baselines.

---

### Task 9: Notices outside the shell; the deployment notice on them

**Files:**

- Create: `W/components/shell/outside-shell-notices.tsx` (+ test), `W/lib/deploy-notices.ts` (+ test), `W/app/gallery/outside-shell/page.tsx`, `outside-shell-demo.tsx`
- Modify: `W/lib/notify/notice-queue.ts`, `notice-queue.test.ts`, `notify-provider.tsx`, `notify-provider.test.tsx`, `W/app/layout.tsx`, `W/components/shell/app-shell.tsx` (loses the provider, calls `useShellNotices()`), `bottom-notice.tsx`, `notice-parts.tsx` (the `info` look), `W/components/deploy-watcher.tsx`, `W/messages/shell/{en,de}.ts` and `W/messages/settings/{en,de}.ts` (the top-level group `deployNotice` of `settings` moves to `shell.deployNotice`, reworded), `W/components/deploy-watcher.test.tsx` (Task 1 put the deploy notice's wording case here: it follows the new strings), `W/app/gallery/sections/notifications-examples.tsx`, `e2e/shell-notifications.spec.ts`, `e2e/visual/admin.visual.spec.ts`, `eslint.config.mjs` (`components/deploy-watcher.tsx` leaves `LEGACY_WEB`)

**Interfaces:**

- Consumes: Task 1.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // notice-queue.ts
  export type NoticeKind = "success" | "error" | "progress" | "info";
  export interface Notice { /* … */ sticky?: boolean }   // sticky: no timeout; it stays until update() replaces it or the person dismisses it
  // notify-provider.tsx: NotifyProvider is mounted once, in the root layout, and draws nothing
  export function useShellNotices(): void;                // the shell calls it; while a shell is mounted OutsideShellNotices renders null
  // outside-shell-notices.tsx
  export function OutsideShellNotices(): ReactElement | null;   // the shell's BottomNotice at every width, only while a notice exists; no wrapper element otherwise
  // deploy-notices.ts — pure
  export function deployNotices(t: WebTranslator<"shell">, reloadNow: () => void): { reloading: Notice; waiting: Notice };
  // reloading: kind "progress"; waiting: kind "info", sticky, action { label: "Reload now", onAction: reloadNow }
  ```
- Copy: "A new version of netrics is ready. Reloading …" / "Eine neue Version von netrics ist da. Wird neu geladen …"; "A new version is ready. It loads with your next page." / "Eine neue Version ist da. Sie lädt mit deiner nächsten Seite."; "Reload now" / "Jetzt neu laden".
- `DeployWatcher` keeps every rule of `W/lib/deploy-skew.ts` (its tests are not edited) and only says its two states through `useNotify`; "Reload now" reloads through `confirmLeave` (`W/lib/leave-check.ts`), so unsaved work is asked about; on a kiosk path (`isKioskPath`) it still reloads without a word and pushes no notice. `OutsideShellNotices` is rendered by the root layout after `children`.
- The watcher cannot fire in a build without a real commit, which is every build the baselines come from: the page state is taken on `/gallery/outside-shell` (a bare page under the root provider with `OutsideShellNotices` and one button per notice of `deployNotices`).

- [ ] **Step 1:** Failing unit tests. `notice-queue.test.ts`: `a sticky notice is not timed out and gives way when update replaces it`; `info is a kind`. `notify-provider.test.tsx`: `a notice pushed outside a shell is shown by OutsideShellNotices`; `with a shell mounted OutsideShellNotices renders nothing and the shell's views show it` (the two never both draw); `unmounting the shell hands over`. `outside-shell-notices.test.tsx`: `renders nothing without a notice` (the container's `innerHTML` is empty: TV mode and the kiosk get no element). `deploy-notices.test.ts`: the two notices' kinds, `sticky`, the action calling `reloadNow`. A component test of `DeployWatcher` with a fake watcher: `"reloading" pushes the progress notice, "on-navigation" the sticky one`; `on a kiosk path nothing is pushed`. Run `pnpm test apps/web/src/lib/notify apps/web/src/components/shell apps/web/src/lib/deploy-notices.test.ts`. Expected: FAIL.
- [ ] **Step 2:** Implement. `pnpm test apps/web/src/lib/deploy-skew.test.ts` passes unedited.
- [ ] **Step 3:** `e2e/shell-notifications.spec.ts` gains (en, de): `on /gallery/outside-shell the waiting notice stays past NOTICE_MS and "Reload now" asks while a field is dirty`; `inside the shell at 1,280 px the same notice is in the search pill and no bottom bar exists`. `pnpm e2e shell-notifications tv-mode kiosk-tabs --project=en --project=de`. Expected: PASS.
- [ ] **Step 4:** State `deploy-notice` (the waiting notice on `/gallery/outside-shell`; `layer`: the notice's bar, so the viewport is snapped and axe checks the bar: the bare page has no content element). `pnpm build && pnpm visual:update admin -g deploy-notice`, `pnpm visual` (the `tv-safety` check of Global Constraints prints nothing; the shell's and the gallery's notification images are unchanged). Commit, PR. Allowance: 10 baselines.

---

### Task 10: The kiosk to `app/(screen)`; `SiteFrame`; `/devices/approve` in it; "No code yet?"

**Files:**

- Move (`git mv`, byte for byte): `W/app/(site)/kiosk/{page.tsx,kiosk-view.tsx,kiosk-view.test.tsx}` → `W/app/(screen)/kiosk/`; create `W/app/(screen)/layout.tsx` (returns its children, nothing else)
- Create: `W/components/site/site-frame.tsx` (+ test), `W/components/shell/shell-frame.tsx` (+ test)
- Rewrite: `W/app/(site)/layout.tsx`; delete `W/components/nav.tsx`
- Modify: `W/lib/kiosk-tab.test.tsx` (its import of `OtherTabScreen` follows the kiosk to `@/app/(screen)/kiosk/kiosk-view`; the import path only), `W/components/shell/top-bar.tsx` and `app-shell.tsx` (onto `ShellBar` and `ShellContent`), `W/components/build/pairing-form.tsx` (+ test), `W/messages/workspace/{en,de}.ts`, `W/components/shell/account-menu.tsx` (an optional first item, see below), `packages/ui/README.md` ("Page patterns": the site frame), `eslint.config.mjs` (the kiosk's two entries move from `LEGACY_WEB` to `DASHBOARD_SURFACES_WEB`; `(site)/layout.tsx` and `components/nav.tsx` leave), `W/app/globals.css` and `globals-css.test.ts` (`.nav`, `.nav-brand`, `.nav-links`, `.brand-dot` go once nothing names them), `e2e/outside-shell-journey.spec.ts`, `e2e/screen-journey.spec.ts` (selectors only), `e2e/visual/build.visual.spec.ts` (the approve states' target)

**Interfaces:**

- Consumes: Tasks 1 (`homeHref`, `loginHref`), 2 (`Logo`), 9 (`OutsideShellNotices` is what says results here).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/components/site/site-frame.tsx (server)
  export function SiteFrame(props: { me: MeResponse | null; children: ReactNode; back?: boolean }): ReactElement;
  // the shell's top bar geometry without area switcher and search: Logo (a link to homeHref()), a ghost Button "Back to the app"
  // (homeHref(); absent for a visitor and when back === false), at the end the shell's AccountMenu for `me` or a secondary Button
  // "Sign in" (loginHref()); under it the shell's content container (data-testid="content") holding the page. Below 720 px the bar is
  // logo and avatar, and "Back to the app" is the account menu's first item.
  // W/components/shell/shell-frame.tsx — the bar's frame and the content container, moved out of top-bar.tsx and app-shell.tsx (their
  // class lists, unchanged), so the shell and SiteFrame share one copy
  export function ShellBar(props: { children: ReactNode } & NativeAttributes): ReactElement;
  export function ShellContent(props: { children: ReactNode; corners?: "start" | "both" } & NativeAttributes): ReactElement;   // data-testid="content"
  PairingForm: adds a Disclosure "No code yet?" under the Code field (so the Screens flyout and /devices/approve both have it)
  ```
- Copy: "Back to the app" / "Zurück zur App"; "No code yet?" / "Noch kein Code?"; "On the TV, open the netrics app (Apple TV) or a browser at {host}/kiosk. The screen shows a pairing code." / "Öffne auf dem TV die netrics-App (Apple TV) oder einen Browser unter {host}/kiosk. Der Bildschirm zeigt einen Kopplungscode." (`{host}` from `W/lib/pairing-host.ts`, as the old welcome page read it).
- The frame asks the API for the person only (`getCurrentMe`) and renders no workspace data. `AccountMenu` is reused as it is; if it needs something only a workspace has, that becomes an optional prop, never a second menu.
- Fallback the design fixes: if the kiosk's proof below fails, the kiosk moves back and `(site)/layout.tsx` renders its children bare for the kiosk's path; say so in the PR.

- [ ] **Step 1:** The kiosk's proof, before anything moves. A throwaway spec `e2e/visual/kiosk-move.visual.spec.ts` (Chromium) snaps the three kiosk messages `tv-safety` does not (pairing, another tab, nothing assigned) at 1,920 × 1,080 and 1,080 × 1,920: `pnpm build && pnpm visual:update kiosk-move` writes six images on today's code.
- [ ] **Step 2:** Move the kiosk, add `(screen)/layout.tsx`, move the lint entries. `pnpm build && pnpm visual kiosk-move tv-safety`. Expected: PASS, all fifteen images byte-identical (`git status --porcelain e2e/visual/__screenshots__` prints only the six untracked-then-added images of Step 1, none modified). Remove the `globals.css` rule for `.button.primary` locally, rebuild, run again: PASS (it is `tv.css` that styles the kiosk's button); restore the rule if anything else still names it. Delete the throwaway spec and its six images before the commit. `pnpm e2e kiosk-tabs tv-mode live-screen-journey --project=en --project=de`: PASS.
- [ ] **Step 3:** Failing unit tests. `site-frame.test.tsx`: `a visitor sees Sign in and no Back to the app`; `a signed-in person sees both and the account menu`; `back={false} hides the button`; `one banner landmark, one main`. `pairing-form.test.tsx`: `"No code yet?" is closed at first, opens, and names the host's /kiosk address`.
- [ ] **Step 4:** Move the shell's bar and content container into `shell-frame.tsx` first: `pnpm build && pnpm visual shell` passes with no image changed. Then implement the frame and the layout; delete `nav.tsx`; the disclosure. `outside-shell-journey.spec.ts` turns on (en, de; `hydrated` on the button first): `"Back to the app" on /settings/account opens the person's workspace`; `/devices/approve signed out goes through /login?next=… and comes back with the code kept` (unchanged behaviour); `at 375 px "Back to the app" is the account menu's first item`.
- [ ] **Step 5:** `pnpm build && pnpm visual:update build -g "approve|pair-flyout"` (the two approve states, 12 images, in the new frame; `pair-flyout`, 10 images, with the disclosure): retaken, none added (`git status --porcelain e2e/visual/__screenshots__ | grep -v "^ M"` prints nothing). `pnpm visual`. `pnpm e2e screen-journey outside-shell-journey shell-menus --project=en --project=de`. Commit, PR. Allowance: 0 new baselines.

---

### Task 11: Sign in and create account (closed sign-up, the terms box)

**Files:**

- Move (`git mv`): `W/app/(auth)/{login,signup}` → `W/app/(entry)/`
- Create: `W/components/entry/auth-failure.ts`, `terms-field.tsx`, each with a test
- Rewrite: `W/app/(entry)/login/{page.tsx,login-form.tsx,login-form.test.tsx}`, `signup/{page.tsx,signup-form.tsx}`, and create `signup/signup-form.test.tsx` (none exists today); the login and sign-up cases leave `W/app/(auth)/auth-forms.test.tsx`
- Modify: `W/messages/auth/{en,de}.ts`, `eslint.config.mjs` (login and sign-up leave `LEGACY_WEB`), `e2e/sign-in-journey.spec.ts`, `e2e/support/entry.ts` (labels), `e2e/visual/admin.visual.spec.ts`
- `W/app/(auth)/layout.tsx` (the old card, with its `auth.css` import) stays for the pages not moved yet; the task that moves the last one out (Task 15 in lane A's order) deletes it.

**Interfaces:**

- Consumes: Tasks 1 (`entry-links.ts`), 3 (`PasswordInput`, `Field` `actionsAfterControl`, `EntryBlock`, `useEntryForm`, `EntryFailure`, the `(entry)` layout), 6 (`setup.terms`, `TERMS_ACCEPTED_HEADER`, `termsAcceptedValue`, `TERMS_NOT_ACCEPTED`), 7 (the `admin` suite's stack sets the two addresses).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // auth-failure.ts — pure, over authErrorMessage (W/lib/auth-errors.ts is not changed)
  export function authFailure(error: AuthErrorLike, locale: Locale, action: AuthAction): EntryFailure<"email" | "password" | "terms" | "token">;
  // USER_ALREADY_EXISTS*, INVALID_EMAIL → email; PASSWORD_TOO_SHORT, PASSWORD_TOO_LONG → password; TERMS_NOT_ACCEPTED → terms;
  // status 403 with action "setup" → token; status 429 and everything else → no field
  // terms-field.tsx
  export function TermsField(props: { terms: Terms; error?: string }): ReactElement;   // a required Checkbox named "terms", not ticked; the two names are links (target="_blank", rel="noreferrer")
  export function termsHeaders(terms: Terms | null): Record<string, string>;          // {} without terms, else { [TERMS_ACCEPTED_HEADER]: termsAcceptedValue(terms) }
  ```
- Copy the design fixes (existing keys are kept where the wording is unchanged):

  | Where                    | English                                                                                                          | German                                                                |
  | ------------------------ | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
  | Sign in, title           | Welcome back                                                                                                     | Willkommen zurück                                                     |
  | Sign in, sentence        | Sign in to change what your screens show.                                                                        | Melde dich an, um zu ändern, was deine Bildschirme zeigen.            |
  | Sign in, 429             | Too many attempts. Wait a few minutes and try again.                                                             | (the existing `authErrors.tooManyAttempts`)                           |
  | Create account, title    | Create your account                                                                                              | Erstelle dein Konto                                                   |
  | Create account, sentence | Then name your workspace and connect a first source.                                                             | Danach benennst du deinen Workspace und verbindest eine erste Quelle. |
  | Password, description    | At least 8 characters.                                                                                           | Mindestens 8 Zeichen.                                                 |
  | Terms box                | I agree to the Terms and the Privacy Policy.                                                                     | Ich stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.   |
  | Terms box, error         | Tick the box to create your account.                                                                             | Setze den Haken, um dein Konto zu erstellen.                          |
  | Closed sign-up           | Sign-up is closed / Accounts on this installation are created by invitation. Ask an administrator to invite you. | (today's strings)                                                     |

- Sign in: Email (`autocomplete="email"`), Password (`PasswordInput`, `current-password`, "Forgot password?" as the field's action with `actionsAfterControl`), "Sign in" with the loading label "Signing in…"; below "No account yet? Create one" only while `setup.signup === "open"`. The server page keeps today's three redirects (signed in: `safeNextPath(next) ?? "/"`; setup pending: `/setup`). Success is `router.replace(safeNextPath(next) ?? "/")`. `next` is carried to nothing else. An API that cannot be reached while the page renders is `PageState kind="error"` in the block with "Try again".
- Create account: Name (`name`), Email (`email`), Password (`new-password`, with its rule from the start), the `TermsField` between Password and the button when `setup.terms` is set, "Create account"; the request carries `termsHeaders(setup.terms)`; an unticked box is the box's own error with the focus on it and no request is sent; `TERMS_NOT_ACCEPTED` is the box's error and `router.refresh()` loads the new links; success is `router.replace("/")`. Closed sign-up: no form, `PageState` at level 1 with "Sign in" as its action.

- [ ] **Step 1:** Failing unit tests. `auth-failure.test.ts`: the mapping above, in both languages; `no result holds the error's own message` (Review Focus 5). `login-form.test.tsx` (mocked auth client): `the email field has autocomplete email, the password current-password`; `a wrong password and an unknown address give the same Banner text`; `429 gives the too-many-attempts text`; `the password is emptied and the email kept after a failure`; `no typed value and no library message appears in any error` (type a marker string, fail with a message that holds another marker, assert neither is in the document outside the inputs' values; Review Focus 5); `success replaces with safeNextPath(next)` for `/workspaces/w1/team` and falls back to `/` for `//host`, `/\host`, `https://example.org`, an array and nothing (Review Focus 5); `the links to sign-up and reset carry no next`; `"Forgot password?" comes after the password in the tab order`. `signup-form.test.tsx`: the three `autocomplete` values; `an address that has an account is the Email field's error`; `a short password is the Password field's error`; `without terms no box and no header`; `with terms: unticked sends no request and focuses the box; ticked sends x-netrics-terms-accepted with the two addresses in order`; `TERMS_NOT_ACCEPTED sets the box's error and refreshes`; `closed sign-up renders no form`. Run `pnpm test apps/web/src/components/entry "apps/web/src/app/(entry)"`. Expected: FAIL.
- [ ] **Step 2:** Move the two folders, write the two pages and the two shared pieces. `pnpm test` (`(auth)/auth-forms.test.tsx` keeps its cases for the four old forms).
- [ ] **Step 3:** `pnpm e2e sign-in-journey password-reset-journey invitation-journey first-run-journey --project=en --project=de` (written in Task 1 against the old pages: they pass unchanged but for labels in `e2e/support/entry.ts`), plus new in `sign-in-journey`: `Enter in the email field submits`; `the error takes the focus` (`toBeFocused` on the alert); `at 375 px the button is in view with the password focused`. `pnpm build && pnpm e2e:mail` (PASS: no terms on that stack yet).
- [ ] **Step 4:** States `sign-in`, `sign-in-error` (a wrong password submitted), `sign-up` (the box unticked), `sign-up-terms-error` (submitted without the box), each `account: "none"`, declared with `entryVariants` and checked with `{ viewport: true, target: page.locator(ENTRY_TARGET) }` (the picture shows both panes; axe and the 320 px check run in German too). `pnpm visual:update admin -g "sign-in|sign-up"`, `pnpm visual admin`. Commit, PR. Allowance: 40 baselines.

---

### Task 12: Confirm your address: the step, `/confirm-email`, resend, wrong address

**Files:**

- Create: `W/app/(entry)/confirm-email/page.tsx`, `W/components/entry/{use-address-confirmation.ts,confirm-step.tsx,confirm-landing.tsx}` with tests, `e2e/mail/confirm-address-journey.spec.ts`
- Modify: `W/lib/api.ts`, `W/lib/home-step.ts` (+ test), `W/app/(entry)/page.tsx`, `W/messages/auth/{en,de}.ts`, `W/messages/api-errors/{en,de}.ts` (the seven new codes: `email_not_confirmed`, `email_already_confirmed`, `email_unusable`, `email_send_limit`, `email_change_limit`, `confirmation_link_invalid`, `email_confirmation_off`), `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 4 (`emailConfirmed`, `emailConfirmation`, `POST /v1/email-confirmation`), 5 (the two routes, their codes), 7 (`waitForMail`, `mailCount`), 9 (the notice bar outside the shell), 11 (the sign-up page that leads here; `EntryBlock` and `useEntryForm` are Task 3's), 16 (`homeStep`, `/` in the entry group).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/api.ts
  export function resendConfirmation(): Promise<void>;                          // POST /v1/me/email-confirmation
  export function changeUnconfirmedEmail(email: string): Promise<MeResponse>;   // PATCH /v1/me/email
  export function confirmEmail(token: string): Promise<ConfirmEmailResponse>;   // POST /v1/email-confirmation
  // W/lib/home-step.ts: homeStep's input gains { email: string; emailConfirmed: boolean; emailConfirmation: "required" | "off" } (the
  // page reads them from /v1/me and the setup status); HomeStep gains { kind: "confirm"; email: string } — returned, also with ?new, when
  // me.user.emailConfirmed === false && setup.emailConfirmation === "required"; checked before "name", after "redirect"
  // use-address-confirmation.ts
  export const RESEND_COOLDOWN_SECONDS = 60;
  export function useAddressConfirmation(input: { email: string }): {
    email: string;                                   // the address the server holds after the last call, never the one typed
    check(): void; checking: boolean; notYet: boolean;   // router.refresh(); notYet once a refresh came back and the step is still shown
    resend(): Promise<void>; resending: boolean; cooldown: number;   // seconds left; 0: it may be pressed
    change(email: string): Promise<boolean>; changing: boolean; changeError: string | null;
    error: string | null };                          // too many mails; the mail could not be sent
  export function useConfirmLink(token: string | null): {
    state: "ready" | "confirming" | "same" | "none" | "other" | "invalid"; confirmedEmail: string | null; confirm(): void };
  ```
- The step re-reads the account when the window gets the focus back (`visibilitychange` to visible, and `focus`), never on a timer. `resend` and `change` ignore a second call while one runs.
- The landing never shows whose address a token is for before a successful press, renders with a missing token as `invalid`, and after `same` does `router.replace("/")`. `other` never navigates by itself. "Sign out and sign in as {confirmed}" signs out through `useSignOut` (the leave check), then `loginHref()`.
- Copy:

  | Where                    | English                                                                          | German                                                                                               |
  | ------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
  | Step, title              | Confirm your address                                                             | Bestätige deine Adresse                                                                              |
  | Step, sentence           | We sent a link to {email}. Open it to go on. It works for 24 hours.              | Wir haben einen Link an {email} geschickt. Öffne ihn, um weiterzumachen. Er gilt 24 Stunden.         |
  | Primary button           | I have confirmed                                                                 | Ich habe bestätigt                                                                                   |
  | Not yet                  | Not confirmed yet. Open the link in the mail first.                              | Noch nicht bestätigt. Öffne zuerst den Link in der Mail.                                             |
  | Secondary button         | Send the link again                                                              | Link noch einmal senden                                                                              |
  | Notice                   | Sent again to {email}.                                                           | Noch einmal an {email} gesendet.                                                                     |
  | Cooldown reason          | You can send it again in {seconds} s.                                            | Du kannst ihn in {seconds} s noch einmal senden.                                                     |
  | 429 `email_send_limit`   | Too many mails for now. Try again in a few minutes.                              | Im Moment zu viele Mails. Versuch es in ein paar Minuten noch einmal.                                |
  | 502                      | The email could not be sent.                                                     | Die Mail konnte nicht gesendet werden.                                                               |
  | Disclosure               | Wrong address?                                                                   | Falsche Adresse?                                                                                     |
  | Its button               | Change address and send                                                          | Adresse ändern und senden                                                                            |
  | `email_unusable`         | This address cannot be used. Try another one.                                    | Diese Adresse kann nicht verwendet werden. Versuch eine andere.                                      |
  | `email_change_limit`     | You changed the address three times today. Try again tomorrow, or sign up again. | Du hast die Adresse heute dreimal geändert. Versuch es morgen noch einmal oder registriere dich neu. |
  | Help line                | Nothing arrived? Check the spam folder, or send the link again.                  | Nichts angekommen? Sieh im Spam-Ordner nach oder sende den Link noch einmal.                         |
  | Landing, sentence        | One more press and your address is confirmed.                                    | Noch ein Klick und deine Adresse ist bestätigt.                                                      |
  | Landing, button          | Confirm address                                                                  | Adresse bestätigen                                                                                   |
  | Done, title              | Address confirmed                                                                | Adresse bestätigt                                                                                    |
  | Done, signed out         | {confirmed} is confirmed. Sign in to go on.                                      | {confirmed} ist bestätigt. Melde dich an, um weiterzumachen.                                         |
  | Done, other account      | {confirmed} is now confirmed. / This browser is signed in as {signedIn}.         | {confirmed} ist jetzt bestätigt. / Dieser Browser ist als {signedIn} angemeldet.                     |
  | Its actions              | Continue as {signedIn} / Sign out and sign in as {confirmed}                     | Als {signedIn} weitermachen / Abmelden und als {confirmed} anmelden                                  |
  | Invalid, title           | This link no longer works                                                        | Dieser Link funktioniert nicht mehr                                                                  |
  | Invalid, text and action | Sign in and send a new one. / Sign in (signed in: Send a new link, to `/`)       | Melde dich an und sende einen neuen. / Anmelden (Neuen Link senden)                                  |

- [ ] **Step 1:** Failing unit tests. `home-step.test.ts`: `an unconfirmed account on an installation that requires confirmation gets "confirm", also with ?new`; `the same account with emailConfirmation "off" gets "name"`; `a confirmed account never gets "confirm"`; `an account with a workspace is redirected whatever its flag` (Review Focus 2). `use-address-confirmation.test.tsx` (fake timers): `resend sends one request, notifies, and counts down from 60`; `a double click sends one request` and `two change calls at once send one` (Review Focus 3); `429 sets the too-many text and starts no cooldown`; `change shows the address of the answer, not the typed one`; `email_unusable is changeError with the one sentence for a taken and for a malformed address`; `the window's focus refreshes; no timer does` (advance ten minutes: `router.refresh` not called). `confirm-landing.test.tsx`: `before the press no address is in the document`; `same replaces to /`; `none shows "Sign in to go on" and the confirmed address`; `other shows both addresses, two actions, and never navigates`; `400 and a missing token show the same page and no address`; `signed in, the invalid page offers "Send a new link"`. Both components in German once (the `mail` project runs in one language).
- [ ] **Step 2:** Implement. The step is the block `/` renders for `confirm`, in the same entry layout as the name form (its footer names the address and offers "Sign out").
- [ ] **Step 3:** `e2e/mail/confirm-address-journey.spec.ts` (`test` from `e2e/mail/fixtures.ts`, so every test is its own client address and no test meets another's budget or an earlier run's; `gotoReady`, `hydrated` on the first button; plus `a second test's first resend passes after this test used its five` as the pin that the header reaches the API): `sign up; / shows the step and POST /v1/workspaces answers 403`; `opening the link confirms nothing: the API still answers 403` (Review Focus 1); `the button confirms; / is "Name your workspace"; the first run goes on to the Overview`; `the link in a second, signed-out context says "Sign in to go on" and that context has no session`; `A's link in B's browser confirms A, names both addresses, stays on the page, and after "Continue as B" B's own step is still there` (Review Focus 1); `a used link and a made-up token show the same page`; `"Send the link again" brings a second mail and the button waits 60 seconds` (Playwright's clock); `the sixth send says "Too many mails for now"`; `a signed-out POST to /api/auth/send-verification-email answers 404 and no mail arrives`; `"Wrong address?" moves the account: the new mail arrives at the new address, the old address gets none, the sentence names the new one`; `an address that has an account is refused with the one message`; `a stale name form in a second tab that meets 403 reloads into the step` (Review Focus 2, with Task 16). `pnpm build && pnpm e2e:mail` three times. Expected: PASS.
- [ ] **Step 4:** States (each with `entryVariants`, `viewport: true`) `confirm-step` (`account: "unconfirmed"`, "Wrong address?" open), `confirm-landing` (the link from `waitForMail`, signed out; the token is in the URL only, never in the picture), `confirm-done` (pressed in that signed-out context). `pnpm visual:update admin -g confirm`, `pnpm visual admin`. Commit, PR. Allowance: 30 baselines.

---

### Task 13: Forgot password and new password; the four routes' headers

**Files:**

- Move (`git mv`) `W/app/(auth)/{forgot-password,reset-password}` → `W/app/(entry)/`, then rewrite `forgot-password/{page.tsx,forgot-password-form.tsx}`, `reset-password/{page.tsx,reset-password-form.tsx}` with tests (their cases leave `auth-forms.test.tsx`)
- Create: `W/next-config.test.ts` (it imports `../next.config`; a test outside `apps/web/src` matches no `include` of `vitest.config.ts` and would never run)
- Modify: `apps/web/next.config.ts`, `W/lib/password-reset.ts`, `password-reset.test.ts`, `W/messages/auth/{en,de}.ts` (`passwordReset.mismatch` and the Confirm label go), `eslint.config.mjs`, `e2e/password-reset-journey.spec.ts`, `e2e/mail/reset-link-journey.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`entry-links.ts`), 3 (`PasswordInput`, `EntryBlock`, `useEntryForm`, the `(entry)` layout), 7 (`waitForMail`, the `mail` project). It does not need Task 11: its two failures (429, a failed send; an invalid token) are worded by `authErrorMessage` and `isInvalidTokenError` directly.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export function newPasswordProblem(password: string, locale: Locale): string | null;   // the second argument goes with the Confirm field
  // next.config.ts: one entry per source "/reset-password", "/setup", "/invite/:path*", "/confirm-email" with
  // Referrer-Policy: no-referrer and Cache-Control: no-store, after the "/:path*" entry (later entries win), as "/oauth/:path*" has
  ```
- Forgot: title "Reset your password"; "We email you a link to choose a new one." / "Wir schicken dir einen Link, mit dem du ein neues wählst."; Email; "Send reset link"; "Remembered it? Sign in". After sending, whatever the address: `PageState kind="success"`, "Check your inbox", today's sentence (valid for 1 hour), actions "Back to sign in" and, quieter, "Use another address" (the form again, empty). 429 and a failed send: the Banner, the form kept.
- New password: ready: "Choose a new password", "New password" (`PasswordInput`, `new-password`, typed once, the rule as its description), "Set new password"; success `PageState kind="success"` "Password changed" / "Other sessions were signed out.", action "Sign in" through `router.replace`. Invalid (from `?error=`, from the API's answer on submit through `isInvalidTokenError`, or no token): `PageState kind="error"` "This link no longer works" with today's two sentences for the two cases, "Request a new link", secondary "Back to sign in".

- [ ] **Step 1:** Failing unit tests. `W/next-config.test.ts`: `each of the four sources carries Referrer-Policy no-referrer and Cache-Control no-store, and comes after the catch-all entry` (Review Focus 5). `password-reset.test.ts`: `newPasswordProblem` with one argument (too short, too long, fine). Forgot form: `the answer is the same PageState for a request that succeeds and for one that the API answers 200 for an unknown address`; `"Use another address" shows an empty form`; `429 keeps the form and the typed address`. Reset form: `autocomplete is new-password and there is one password field`; `INVALID_TOKEN on submit turns the block into "This link no longer works"`; `success shows "Password changed" and Sign in replaces`; `?error= and a missing token show the error state with the sentence of their case`.
- [ ] **Step 2:** Move, implement.
- [ ] **Step 3:** `pnpm e2e password-reset-journey --project=en --project=de`; `pnpm build && pnpm e2e:mail` (`reset-link-journey`: one field now; plus `GET /reset-password, /setup, /invite/x and /confirm-email answer with Referrer-Policy: no-referrer and Cache-Control: no-store` through `page.request`). Expected: PASS.
- [ ] **Step 4:** States (each with `entryVariants`, `viewport: true`) `forgot-sent`, `reset-ready` (the link from `waitForMail`), `reset-invalid` (`?error=INVALID_TOKEN`). `pnpm visual:update admin -g "forgot|reset"`, `pnpm visual admin`. Commit, PR. Allowance: 30 baselines.

---

### Task 14: First setup

**Files:**

- Move (`git mv`) `W/app/(auth)/setup` → `W/app/(entry)/`, then rewrite `setup/{page.tsx,setup-form.tsx}` with a test (its cases leave `auth-forms.test.tsx`)
- Modify: `W/app/gallery/entry-frame/{page.tsx,entry-frame-demo.tsx}`, `W/messages/auth/{en,de}.ts`, `eslint.config.mjs`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Task 11 (`EntryBlock`, `useEntryForm`, `authFailure` with action `"setup"`).
- Block: title "Set up netrics" (lowercase); "Create the first account. It becomes the owner of your first workspace."; "Setup token" (`PasswordInput`, `autoComplete="off"`, prefilled from `?token=`, description today's hint about the API log and `NETRICS_SETUP_TOKEN`), Name, Email, Password (`new-password`); "Create owner account". No terms box (the operator publishes the terms; the server exempts this path). 403 is the token field's error ("The setup token is invalid or was already used.") with the focus. Success: `router.replace("/")`. Not needed any more: redirect to `/login`; signed in: to `/`, as today.
- The e2e and visual stacks run with open sign-up, where `/setup` redirects away: no journey opens it, and its page state is taken on the entry frame's gallery page, which gets an example `?example=setup` rendering the app's real `SetupForm` inside `EntryShell` (the form needs no server data).

- [ ] **Step 1:** Failing component tests: `the token field is a password field with autocomplete off and holds ?token=`; `name, email and password carry name, email and new-password`; `the request carries x-netrics-setup-token and no terms header`; `403 is the token field's error and focuses it`; `success replaces, never pushes: Back after setup does not return to the token's URL` (assert `router.replace("/")` and that `router.push` was not called; Review Focus 5); `the token is in no error text, no notice and no storage`.
- [ ] **Step 2:** Move, implement; the gallery example.
- [ ] **Step 3:** State `setup` (`/gallery/entry-frame?example=setup`, `entryVariants`, `viewport: true`). `pnpm build && pnpm visual:update admin -g setup`, then two runs, since a first argument `admin` selects the admin stack only: `pnpm visual admin -g setup` and `pnpm visual gallery -g entry-frame` (the gallery page's own twelve images are unchanged). Commit, PR. Allowance: 10 baselines.

---

### Task 15: Invitation

**Files:**

- Move (`git mv`) `W/app/(auth)/invite` → `W/app/(entry)/`, then rewrite `invite/[token]/{page.tsx,invitation-actions.tsx}` with tests; delete `W/app/(auth)/layout.tsx` and `auth-forms.test.tsx` when this is the last page to leave `(auth)` (it is, in lane A's order)
- Create: `e2e/mail/terms-journey.spec.ts`
- Modify: `playwright.mail.config.ts` (the API gains `TERMS_ENV`), `e2e/mail/emailed-invitation-journey.spec.ts`, `e2e/mail/reset-link-journey.spec.ts` and `confirm-address-journey.spec.ts` (their sign-ups tick the box), `e2e/invitation-journey.spec.ts` (the invitee's half only: the admin's half is `inviteMember`, which Task 21 owns), `W/messages/auth/{en,de}.ts`, `eslint.config.mjs`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 4 (accept confirms), 6, 7, 11 (`TermsField`, `termsHeaders`, `useEntryForm`), 12 (it edits the journey Task 12 creates), 20's role sentences if merged (else this task adds the four `common.roleSentences` keys with the wording of Task 20's table and Task 20 reuses them).
- Five blocks from the preview and the session, each pending one opening with "Join {workspace}" / "{workspace} beitreten", "You were invited as {role} with {email}." and the role's sentence:
  - signed out: Email (read-only, description "The invitation is for this address."), Name, Password (`new-password`), `TermsField` where the installation has terms, "Create account and join"; below "Already have an account for {email}? Sign in" (`loginHref({ next: inviteHref(token) })`). The sign-up carries `x-netrics-invitation-token` and `termsHeaders(…)`, then the accept call; if the account was made and the accept fails, the block becomes the signed-in one with the error as its Banner (nothing is typed twice);
  - signed in as the invited address: "Accept invitation" and "Not now" (`homeHref()`); success goes to the workspace's Overview;
  - signed in as someone else: `Banner tone="warning"` "You are signed in as {signedIn}. This invitation is for {invited}." and one button "Sign out and continue" (then the signed-out block);
  - used, withdrawn, expired: `PageState` titled with the workspace's name, today's sentence, action "Sign in";
  - unknown: `PageState kind="not-found"` "Invitation not found" / "This link is not valid. Check that you copied it completely."
- Accept errors: 403 `invitation_email_mismatch` in the catalog's words; 410 switches the block to that state; anything else the Banner. The preview shows the workspace's name, the invited address, the role and the state, nothing else.

- [ ] **Step 1:** Failing component tests: one per block; `the email field is read-only and carries autocomplete email, the password new-password`; `the sign-up carries the invitation header, and the terms header only with terms`; `an unticked box sends nothing`; `sign-up succeeds and accept fails: the signed-in block with the Banner, the name and password not asked again`; `410 on accept switches to the used state`; `the token is in no text, notice or storage; the sign-in link's next is the invitation's own path` (Review Focus 5).
- [ ] **Step 2:** Move, implement; `ls "apps/web/src/app/(auth)"` fails (the folder is gone); `auth.css` is now imported by `(onboarding)` only, and by nothing if Tasks 16 and 17 are merged.
- [ ] **Step 3:** Journeys. `pnpm e2e invitation-journey --project=en --project=de` (Task 1's cases, on the new blocks). `terms-journey` (`mail` project, the stack now sets the two addresses): `the box is there, unticked; sending without it creates no account (a second sign-up with the same address still succeeds)`; `with it the account exists`; `the invitation's sign-up shows and needs the same box`. `emailed-invitation-journey` (the admin's half stays `inviteMember`; what the Team page says after inviting is Task 21's case): `the mailed link creates an account that never sees the confirm step: / is "Name your workspace" or the workspace, and no confirmation mail arrived` (Review Focus 2). `pnpm build && pnpm e2e:mail` three times.
- [ ] **Step 4:** State `invitation` (`entryVariants`, `viewport: true`; signed out; the link from `waitForMail` after the seed's admin invited `dana@example.org`). `pnpm visual:update admin -g invitation`, `pnpm visual admin`. Commit, PR. Allowance: 10 baselines.

---

### Task 16: Name your workspace (`/`, `/?new=1`) and the shell's new-workspace flyout

**Files:**

- Move: `W/app/(onboarding)/page.tsx` → `W/app/(entry)/page.tsx` (rewritten); delete `W/app/(onboarding)/create-workspace-form.tsx` and `create-workspace-form.test.tsx` (Task 1 split it from `auth-forms.test.tsx`; its cases move to `new-workspace-form.test.tsx`)
- Create: `W/lib/home-step.ts` (+ test), `W/components/workspace/{new-workspace-form.tsx,use-new-workspace.ts}` with tests, `W/components/shell/new-workspace-flyout.tsx` (+ test)
- Modify: `W/components/shell/{app-shell.tsx,workspace-switcher.tsx}` and tests, `W/lib/commands/built-in.ts` (+ test; a new action "Create workspace"), `W/messages/{auth,shell,workspace}/{en,de}.ts`, `eslint.config.mjs`, `e2e/first-run-journey.spec.ts`, `e2e/shell-menus.spec.ts`, `e2e/shell-palette.spec.ts`, `e2e/workspace-delete-journey.spec.ts` (selectors), `e2e/support/entry.ts` (`nameWorkspace` reads the workspace id from the Overview's URL, where the form now lands, not from `…/welcome`), `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`overviewHref`, `homeHref`), 3 (`EntryBlock`, the `(entry)` layout, whose footer says who is signed in and offers "Sign out"), 4 (`email_not_confirmed`), 9 (notices outside the shell).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/home-step.ts — pure (Task 12 adds "confirm")
  export type HomeStep = { kind: "redirect"; to: string }
    | { kind: "name"; again: boolean; back: { id: string; name: string } | null; oauth: "failed" | "connected" | null };
  export function homeStep(input: { workspaces: readonly { id: string; name: string }[];
    query: Record<string, string | string[] | undefined> }): HomeStep;
  // with workspaces and no ?new: redirect to the first, carrying ?oauth=; with ?new or without a workspace: "name" (again: there are workspaces)
  // use-new-workspace.ts
  export function useNewWorkspace(options?: { onGate?: () => void }): { name: string; setName(v: string): void; demo: boolean; setDemo(v: boolean): void;
    dirty: boolean; pending: boolean; nameError: string | null; error: string | null; submit(): Promise<{ workspaceId: string } | null> };
  // demo starts ticked (owner decision 5); submit calls createWorkspace(name, withDemo) (W/lib/api.ts reads the browser's zone itself); a name of
  // spaces only or over 100 characters is nameError; 403 email_not_confirmed calls onGate (default router.refresh()) and sets no error
  export function NewWorkspaceForm(props: { form: ReturnType<typeof useNewWorkspace>; autoFocus?: boolean }): ReactElement;   // the two fields; the button is the caller's
  // new-workspace-flyout.tsx — owned by the shell, not URL state; lifecycle from form-flyout.tsx
  export function useNewWorkspaceFlyout(): { open(): void };   // the switcher, Settings' danger card (Task 23) and the palette call it
  // the flyout passes onGate: () => window.location.assign(homeHref({ new: true })): inside the shell a refresh would change nothing, and
  // /?new=1 is where an unconfirmed account that already has workspaces (mail was turned on later) meets the confirm step
  ```
- Page block: title "Name your workspace" / "Benenne deinen Workspace" (for one more: "New workspace"); "A workspace has its own dashboards, sources, screens and team."; "Workspace name" (placeholder "e.g. Acme", `autocomplete="organization"`, the focus on it); the `Checkbox` "Add demo data and a sample dashboard" with "Generated numbers to explore with. Delete them any time under Sources."; "Create workspace"; under the button "Next: connect a source, create a dashboard, pair a screen."; for `?new` with workspaces, below, "Back to {first workspace}". Footer: "Signed in as {email}", "Sign out". `?oauth=failed` without a workspace is the block's Banner. Success: `overviewHref(id)` (not `…/welcome`); from the flyout a full navigation (`window.location.assign`).

- [ ] **Step 1:** Failing unit tests. `home-step.test.ts`: the three jobs of `/`; `?oauth= is carried on the redirect and kept for the Banner without a workspace`; arrays and unknown values. `use-new-workspace.test.tsx`: `demo starts ticked and is sent as withDemo`; `a name of spaces is the field's error and sends nothing`; `a double submit sends one request`; `403 email_not_confirmed reloads into the step: onGate is called and no error text is set` (Review Focus 2); `another failure is the error and keeps the name`. `new-workspace-flyout.test.tsx`: `each opening is a new form`; `Cancel with a typed name asks`; `success navigates with a full load`; `403 email_not_confirmed goes to /?new=1 with a full load` (Review Focus 2). `built-in.test.ts`: `"Create workspace" is offered and opens the flyout`.
- [ ] **Step 2:** Implement; the switcher's "New workspace" opens the flyout (it no longer links to `/?new=1`; the page stays for direct links).
- [ ] **Step 3:** Journeys (en, de). `first-run-journey`: `sign up, name the workspace, land on the Overview` (was `…/welcome`; the old welcome steps' cases are `fixme` for Task 17 if they break); `"Sign out" on the name page signs out`; `/?new=1 shows "New workspace" and "Back to …"`. `shell-menus`: `"New workspace" in the switcher opens the flyout; creating lands on the new workspace's Overview`. `shell-palette`: `"Create workspace" opens the same flyout`. `workspace-delete-journey` green.
- [ ] **Step 4:** States `name-workspace` (`account: "confirmed"`, `workspace: false`; `entryVariants`, `viewport: true`), `new-workspace-flyout` (`layer`: the flyout). `pnpm build && pnpm visual:update admin -g workspace`, `pnpm visual` (shell images unchanged). Commit, PR. Allowance: 20 baselines.

---

### Task 17: The first run on the Overview; `…/welcome` redirects; the old onboarding goes

**Files:**

- Move: `W/app/(onboarding)/workspaces/[workspaceId]/welcome/page.tsx` → `ws/welcome/page.tsx` (rewritten: it only redirects); the `(onboarding)` folder is then empty and goes
- Delete: `W/components/onboarding/**` (with `onboarding.test.tsx`), `W/lib/onboarding.ts` and its tests
- Modify: `W/lib/overview.ts`, `overview.test.ts`, `W/lib/preferences.ts`, `preferences.test.ts`, `ws/(overview)/{page.tsx,get-started.tsx,page.test.tsx}`, `ws/workspace-i18n.test.tsx` (its `GetStarted` fixture's steps gain `next` and `chip`; its wording assertions follow the new card), the Add source wizard's done step and Connect step (`ws/connections/new/**`: the hand-over href and the explainer sentences), `W/messages/{workspace,sources}/{en,de}.ts` (the `onboarding` keys of `auth` go), `eslint.config.mjs`, `e2e/first-run-journey.spec.ts`, `e2e/overview-journey.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 10 (the pair flyout's disclosure is in), 16 (`overviewHref`, the name page lands on the Overview); `addSourceHref`, `newDashboardHref`, `pairHref` (`W/lib/build-links.ts`), `addDemoContent` (`W/lib/api.ts`).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/overview.ts (hasRealSource, hasDemoSource and DEMO_CONNECTOR_ID move here unchanged)
  export type StartStep = { id: "source" | "dashboard" | "screen"; done: boolean; next: boolean;   // next: the first step that is not done and not disabled
    href: string; disabledReason: string | null; chip: "demo" | null };
  export function getStartedSteps(input: { realSources: number; demoSource: boolean; dashboards: number; screens: number;
    can: { addSource: boolean; createDashboard: boolean; pair: boolean };
    hrefs: Record<StartStep["id"], string>; reasons: Record<StartStep["id"], string> }): StartStep[];
  // source is done only with a real source; with demo data alone it stays open and carries chip "demo"; the sample dashboard counts for step 2
  export function startHrefs(workspaceId: string, input: { realSources: number; newestDashboardId: string | null }): Record<StartStep["id"], string>;
  // source: addSourceHref; dashboard: newDashboardHref(…, realSources > 0 ? "overview" : "blank"); screen: pairHref(…, { dashboardId: newest })
  export function showGetStarted(input: { steps: readonly StartStep[]; dashboards: number; hidden: boolean }): "alone" | "above" | "none";
  // alone: the project has no dashboard (stage 3's rule, kept; hidden is ignored); above: a step is open and it is not hidden; else none
  export function canExploreDemo(input: { demoSource: boolean; can: { addSource: boolean; createDashboard: boolean } }): boolean;
  export function welcomeRedirect(input: { workspaceId: string; step: string | string[] | undefined; canPair: boolean }): string;
  // ?step=screen with devices:manage → pairHref(workspaceId); everything else → overviewHref(workspaceId)
  // W/lib/preferences.ts
  export const GET_STARTED_COOKIE: string;
  export function parseGetStartedHidden(value: string | undefined): ReadonlySet<string>;   // workspace ids; anything malformed: empty
  export function getStartedHiddenCookie(hidden: ReadonlySet<string>): string;            // at most 20 ids, the newest kept
  ```
- The card: description "Three steps to your first number on a screen." / "Drei Schritte bis zu deiner ersten Zahl auf einem Bildschirm."; each step "Done" or one marked "Next step"; the chip "Demo data added" / "Demodaten hinzugefügt"; the quiet action "Explore with demo data" / "Mit Demodaten ausprobieren" while `canExploreDemo` (a progress notice, then the sample dashboard; a failure is a notice with today's sentence); "Hide" / "Ausblenden" in the card's menu once a dashboard exists (the cookie, read on the server so nothing flashes).
- What the old pages did must live somewhere (the spec's table "What it replaces"): the task checks that Add source's first step offers the custom API builder (if not, a `CardLink` to `custom-apis/new` under the grid), compares the five explainer sentences of the old source step with the Connect step's descriptions and moves the ones it lacks (none is dropped), and makes the done step's "Build a dashboard" lead to `startHrefs(…).dashboard`. Each outcome is listed in the PR.

- [ ] **Step 1:** Failing unit tests. `overview.test.ts`: `demo data does not finish step 1 and sets the chip`; `a real source finishes it`; `the sample dashboard finishes step 2`; `next is the first open step the role may take`; `showGetStarted`: no dashboard → alone even when hidden; a dashboard and an open step → above; hidden → none; all done → none; `canExploreDemo` for each of its three conditions; `startHrefs`: `?new=blank` before a source, `?new=overview` after, the newest dashboard in the pair link; `welcomeRedirect`: no step, `step=screen` with and without `devices:manage`, `step=nope`, an array. `preferences.test.ts`: round trip, 21 ids keep the newest 20, garbage parses empty.
- [ ] **Step 2:** Implement; the redirect page; delete the onboarding files; `git grep -n "components/onboarding\|lib/onboarding\|welcomePath\|connectSourcePath\|styles/auth.css" -- apps/web/src` prints nothing, or only `app/(auth)/layout.tsx` while Task 15 has not deleted it (Task 24 deletes `auth.css` itself).
- [ ] **Step 3:** Journeys (en, de; `hydrated` on the card's first link). `first-run-journey`: `the Overview shows "Get started" first, with "Connect a source" as the next step`; `a source, a dashboard and a paired kiosk (the pairing helper) turn all three done`; `…/welcome redirects to the Overview and …/welcome?step=screen opens the pair flyout`; `"Explore with demo data" on a workspace made without it opens the sample dashboard`; `"Hide" removes the card and a reload keeps it hidden`; `an invited viewer sees the steps dimmed with their reasons`. `overview-journey`, `add-source-journey`, `screen-journey` green.
- [ ] **Step 4:** State `overview-get-started` (the seed's `demo: true`: the card above the sample dashboard). `pnpm build && pnpm visual:update admin -g overview`, then `pnpm visual:update build -g overview` (the stage 3 Overview states are retaken and compared for nothing but the card). `pnpm visual`. Commit, PR. Allowance: 10 baselines.

---

### Task 18: Account

**Files:**

- Rewrite: `W/app/(site)/settings/account/page.tsx`; create beside it `language-card.tsx`, `password-card.tsx`, `session-card.tsx`, `account-cards.test.tsx`, `loading.tsx`; delete `account-forms.tsx`, `account-forms.test.tsx` (cases move)
- Modify: `W/messages/account/{en,de}.ts`, `eslint.config.mjs`, `e2e/account-journey.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`homeHref`, `loginHref`, `overviewHref`), 3 (`PasswordInput`), the new password's rule from `W/lib/password-reset.ts` (`newPasswordProblem`, with whatever arguments it has when this task starts: Task 13 removes the second; no second copy of the rule), 4 (`me.user.emailConfirmed`, `setup.emailConfirmation`), 9, 10 (`SiteFrame`); `setMyLocale`, `changePassword`, `useSignOut`.
- Page (site frame, `Page` of default width, cards in a column of at most 720 px): `PageHeader` "Account" with the email as description. `Card` "Profile": `KeyValueList` of Name and Email, no control; an unconfirmed address on an installation that requires confirmation carries the neutral chip "Not confirmed" / "Nicht bestätigt" and the link "Confirm" / "Bestätigen" (`homeHref()`). `Card` "Language": a `Select` ("Automatic ({language})", then the languages) that saves on change with a notice in the new language. `Card` "Password": "Current password" (`current-password`), "New password" (`new-password`, once, with its rule), "Change password"; success empties the fields and notifies "Password changed. Your other sessions were signed out."; a wrong current password is that field's error; 429 the card's error line. `Card` "Workspaces": a compact `DataTable` (Workspace as the row's link to `overviewHref`, Role); no leave action. `Card` "Session": "Sign out"; a failure is the card's error line. Signed out: redirect to `loginHref()` without `next`, as today.

- [ ] **Step 1:** Failing component tests: `the profile card has no control`; `"Not confirmed" and its link show only for emailConfirmed false with confirmation required`; `the language select saves on change and notifies`; `the two password fields carry current-password and new-password`; `a wrong current password is the first field's error and focuses it`; `429 is the card's error line`; `success empties both fields`; `a failed sign-out renders the card's error line` (the milestone's known gap: until now tested through the hook only); `no typed password appears in any message`.
- [ ] **Step 2:** Implement. `account-journey` (en, de): Task 1's cases plus `sign out fails once (the request is blocked with page.route) and the card says so; the second press signs out`. Expected: PASS.
- [ ] **Step 3:** State `account` (the seed's owner; the site frame's content). `pnpm build && pnpm visual:update admin -g account`, `pnpm visual admin`. Commit, PR. Allowance: 10 baselines.

---

### Task 19: Status; not found, errors and the global error

**Files:**

- Rewrite: `W/app/(site)/status/page.tsx`; create `status/check-again.tsx`; keep `rendered-at.tsx`'s rule (the viewer's zone)
- Create: `W/app/not-found.tsx`, `W/app/(site)/error.tsx`, `W/app/(entry)/error.tsx`, `W/app/global-error.tsx`, `W/app/global-error.test.tsx`, `W/app/not-found.test.tsx`
- Modify: `W/messages/{shell,account,settings}/{en,de}.ts` (the status page's strings are `settings.statusPage` today and move to `shell.status`), `eslint.config.mjs`, `docs/milestones/18-web-ui-redesign.md` (the "tokens outside the root layout" gap), `e2e/outside-shell-journey.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 2 (`Logo`), 10 (`SiteFrame`); `RouteError` (`W/components/page/route-states.tsx`), `fetchApiHealth`, `getCurrentMe`.
- Status (public, versions and commits for everyone, as today): `PageHeader` "Status", description "Checked at {time}", action "Check again" (`router.refresh()`); at most one `Banner tone="error"` when the API cannot be reached, with today's reason; `Card` "Service": `KeyValueList` of API (`StatusChip` "Live" ok, "Unreachable" error), Ready ("Ready" ok, "Not ready" error, "Unknown" neutral), Database ("Up", "Down", "Unknown"); `Card` "Versions": Web and API, each "0.3.2 (a45ce24)", the commit in the mono face.
- `app/not-found.tsx`: `SiteFrame` with `getCurrentMe()`, `PageState kind="not-found"` "This page does not exist" / "Diese Seite gibt es nicht", "The link may be old, or it leads to a workspace you are not a member of.", action "Back to the app" (`homeHref()`), for a visitor "Sign in". One page for an unknown URL and for someone else's workspace.
- **No `app/error.tsx`** ("Resolved while planning"): `(site)/error.tsx` and `(entry)/error.tsx` render `RouteError` with Next's `retry`, inside their group's layout. `app/global-error.tsx` renders its own `<html lang data-theme="system">` with the admin stylesheet and the fonts' classes, `Logo` and one `PageState kind="error"` with "Reload"; it has no catalog provider: its strings come from both catalogs, chosen by the document's language as it was when the error happened (read once, on first render; English when unknown).
- If Task 10 took its fallback (the kiosk stayed under `(site)` with a bare layout for its path), `(site)/error.tsx` would sit above the kiosk: it is then not created, the account and status pages get an `error.tsx` each in their own folder, and the PR says so.

- [ ] **Step 1:** Failing tests. `global-error.test.tsx`: `renders html with data-theme and the font classes, the logo and one alert`; `with lang="de" on the document the German strings, with nothing English`; `"Reload" calls reset`. `not-found.test.tsx`: `a visitor gets "Sign in", a signed-in person "Back to the app"`; `the text is the same for both`. A status component test: the three rows' chips for up, down and unknown; the Banner only when unreachable. A boundary test beside `eslint.layering.test.ts`: `no loading.tsx, error.tsx or not-found.tsx exists at app/, at ws/, at or above ws/dashboards/[dashboardId]/ (but the two that stage 3 left there), or under app/(screen)/` (reads the tree; `app/not-found.tsx` and `app/global-error.tsx` are the named exceptions).
- [ ] **Step 2:** Implement. `outside-shell-journey` (en, de): `/status signed out shows Sign in, signed in the account menu; "Check again" changes "Checked at"`; `someone else's workspace and an unknown URL show the same not-found page` (compare the two `main` texts); `/workspaces/<other>/dashboards/<id>/tv of a non-member shows it too and a member's TV mode is unchanged` (`tv-mode` journey green; this is the one place the stage opens a `…/tv` URL, as a non-member, and the spec says so). Trigger `global-error` once by hand in a development build and note it in the PR.
- [ ] **Step 3:** States `status` (signed out; "Checked at" and the two versions masked: they are the run's own), `not-found` (signed in, an unknown URL). `pnpm build && pnpm visual:update admin -g "status|not-found"`, `pnpm visual` (the `tv-safety` check prints nothing). Commit, PR. Allowance: 20 baselines.

---

### Task 20: Team: members table, member flyout, change role, remove, leave

**Files:**

- Create: `W/lib/team.ts`, `team.test.ts`; `ws/team/{members-table.tsx,members-table.test.tsx,member-flyout.tsx,member-flyout.test.tsx,use-member-actions.ts,team-query.ts,team-query.test.ts,loading.tsx,error.tsx}`
- Rewrite: `ws/team/page.tsx`
- Modify: `ws/team/members-manager.test.tsx` (Task 1 split it out: the member-row cases move to `members-table.test.tsx`, the invitation cases stay), `ws/team/members-manager.tsx` (its member rows go; until Task 21 its invite form and invitation rows stay, rendered under the new table so no function is lost between the tasks), `W/messages/{workspace,common,settings}/{en,de}.ts` (Team's strings are `settings.members` today and move to `workspace.team`; a destructive question already opens on Cancel, so `confirm-dialog.tsx` is not changed), `eslint.config.mjs`, `e2e/team-journey.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`teamHref`), 2 (merged first: the layer state and `shell-area-admin` show the top bar with the logo), 8 (not for this table: members have a menu), `useFlyoutParam`, `useListQuery`, `useFormFlyout`, `GuardedFlyout`, `useConfirmation`, `useFocusAfterRemoval`, `listMembers`, `updateMemberRole`, `removeMember`, `can`, `canManageMember` (`@netrics/domain`).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/team.ts — pure
  export const ROLES: readonly WorkspaceRole[];                                             // owner, admin, editor, viewer: highest first
  export function rolesGrantableBy(actor: WorkspaceRole): WorkspaceRole[];                  // today's rule, moved
  export function roleOptionsForTarget(actor: WorkspaceRole, target: WorkspaceRole): WorkspaceRole[];   // today's rule, moved
  export function isOnlyOwner(members: readonly { userId: string; role: WorkspaceRole }[], userId: string): boolean;
  export function sortMembers<M extends { role: WorkspaceRole; name: string }>(members: readonly M[], locale: string): M[];   // owners first, then by name
  export type RoleChangeKind = "grant-owner" | "raise" | "lower";
  export function roleChangeKind(from: WorkspaceRole, to: WorkspaceRole): RoleChangeKind;   // to owner: grant-owner; else by ROLES' order
  export const ROLE_SENTENCE_CLAIMS: Record<WorkspaceRole, { may: readonly WorkspaceAction[]; mayNot: readonly WorkspaceAction[] }>;
  // what each role's sentence names, as actions: the unit test checks every entry with can()
  export function memberMenu(input: { actor: { userId: string; role: WorkspaceRole }; target: { userId: string; role: WorkspaceRole };
    onlyOwner: boolean }): { changeRole: boolean; remove: boolean | "only-owner"; leave: boolean | "only-owner" };
  // ws/team/team-query.ts
  export function parseTeamQuery(query: Record<string, string | string[] | undefined>): { q: string; member: string | null; invite: boolean };
  ```
- Page: `Page width="full"`; `PageHeader` "Team", description "5 members, 2 invitations open. Your role: Admin.", primary action "Invite member" (`teamHref(…, { invite: true })`; without `members:add` disabled with "Only owners and admins invite members."). Section "Members": `DataTable` with Member (primary: `Avatar`, name, email as second line, the neutral chip "You" on the own row; the row link a `ShallowLink` to `?member=<userId>`), Role (text), Joined (relative, the absolute time as tooltip, low priority); sorted owners first then by name, sortable by name and joined; `Toolbar` with a search over name and email (`?q=`) and the count from 8 members on. Row menu "Actions for {name}": "Change role" (opens the flyout), "Remove from workspace" (danger), on the own row "Leave workspace" (danger, every role); the only owner's Leave and Remove disabled with "You are the only owner. Make someone else an owner first.". Every member may open the page (`members:view`).
- Member flyout (`?member=<userId>`, lifecycle from `form-flyout.tsx`): title the name, description the email, icon the `Avatar`; for a reader who may not change the member a `KeyValueList` (Joined, Role) and the line that owners and admins change roles; else "Role" as a one-column `CardOptionGroup` of `roleOptionsForTarget`, each option with its sentence; footer Cancel, "Change role" (disabled with "No changes to save." while unchanged), at the footer's start "Remove from workspace" (danger). An unknown `?member=` is dropped with a notice (`useFlyoutParam`'s `valid`).
- The role sentences (catalog `common.roleSentences`; Task 15 uses the same keys, whichever task merges first adds them with exactly this text):

  | Role                | English                                                                                                  | German                                                                                                                     |
  | ------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
  | Owner / Inhaber     | Everything, including deleting the workspace and managing other owners.                                  | Alles, auch den Workspace löschen und andere Inhaber verwalten.                                                            |
  | Admin               | Everything except deleting the workspace: members, sources, screens, data, dashboards.                   | Alles außer den Workspace löschen: Mitglieder, Quellen, Bildschirme, Daten, Dashboards.                                    |
  | Editor / Bearbeiter | Builds dashboards, adds sources, edits and publishes data. Sees screens, cannot change them or the team. | Baut Dashboards, verbindet Quellen, bearbeitet und veröffentlicht Daten. Sieht Bildschirme, ändert sie und das Team nicht. |
  | Viewer / Betrachter | Sees dashboards, sources and data. Changes nothing.                                                      | Sieht Dashboards, Quellen und Daten. Ändert nichts.                                                                        |

- The questions (all `useConfirmation`; the button is busy while the request runs and a second press does nothing):

  | Action      | Title                                                | Text                                                                                            | Button                                               |
  | ----------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
  | Raise       | "Make {name} an admin?" / "{name} zum Admin machen?" | the new role's sentence, and "Now: Editor."                                                     | "Make admin"                                         |
  | Lower       | "Change {name} to viewer?"                           | the new role's sentence, "Now: Admin.", and "They lose what the role does not include at once." | "Change to viewer"                                   |
  | Grant owner | "Make {name} an owner?"                              | the owner sentence and "Only an owner can undo this."                                           | "Make owner" (destructive look, the focus on Cancel) |
  | Remove      | "Remove {name} from {workspace}?"                    | "{email} loses access at once. What they built stays in the workspace."                         | "Remove member" (destructive)                        |
  | Leave       | "Leave {workspace}?"                                 | "You lose access at once. An owner or admin has to invite you again."                           | "Leave workspace" (destructive)                      |

- After each: a notice ("Dana Müller is now an admin.", "Removed Dana Müller."), the row updated or gone, the focus on the next row. After leaving: `window.location.assign(homeHref())` in the same tick as the answer, with no read of the workspace in between. 409 `last_owner`: the flyout's Banner "A workspace needs an owner. Make someone else an owner first."; 403 and 404: a notice that the member or the permission changed, and the list is read again.

- [ ] **Step 1:** Failing unit tests. `team.test.ts`: `rolesGrantableBy and roleOptionsForTarget agree with canManageMember for every pair of actor and target role` (sixteen pairs, each of add, change-role, remove; Review Focus 4); `isOnlyOwner` with one owner, two owners, none; `memberMenu` for the own row of every role, the only owner's own row, an admin on an owner, an editor on anyone; `roleChangeKind` for all twelve changes; `every action a role's sentence names passes can(), every one it denies fails it` (fails when a role gains or loses one of the things its sentence names); `sortMembers` with accents. `team-query.test.ts`: `{}`, arrays, `invite=0`, `member=` empty. `member-flyout.test.tsx`: `a reader sees a KeyValueList and no option`; `only roleOptionsForTarget's roles are offered`; `"Change role" is disabled with its reason until another role is picked`; `409 last_owner is the Banner and the flyout stays open with the choice kept`.
- [ ] **Step 2:** Implement the lib, the table, the flyout, the actions; boundaries in `ws/team/`.
- [ ] **Step 3:** `team-journey.spec.ts` (en, de; `hydrated` on the first row link; a second context for the other person), turning on Task 1's `fixme` cases of this task: `changing a role asks; Cancel changes nothing and sends no request; confirming updates the row and notifies`; `granting owner opens on Cancel and says only an owner can undo it`; `the only owner cannot leave or be removed: both are disabled with the reason, and a forced PATCH that answers 409 shows the Banner` (Review Focus 4); `an editor leaves and lands on / after a full load; no request to the workspace is sent after the answer` (collect requests; Review Focus 4); `remove asks and names the workspace; the focus lands on the next row`; `a member removed elsewhere while their flyout is open: Save answers 404, a notice says it changed, the row is gone` (Review Focus 4); `a viewer sees no menu but their own Leave`; `?member=<unknown id> shows the list, a notice and no parameter`; `?member= on reload opens the flyout; Back with a changed role asks`; `a double click on the question's button sends one request`; `at 375 px a row is two lines and the flyout a bottom sheet`.
- [ ] **Step 4:** States `team` (the seed's four members and one invitation; the Joined cells and, until Task 21, the old invitation rows' dates masked) and `member-flyout` (an editor's flyout, opened by the owner; `layer`). `pnpm build && pnpm visual:update admin -g "team|member"`, then `pnpm visual:update shell -g area-admin` (the 48 `shell-area-admin` images are retaken: the page behind them changed). `pnpm visual`. Commit, PR. Allowance: 20 baselines.

---

### Task 21: Team: invitations table, invite flyout, shown once, revoke; palette and hash

**Files:**

- Create: `ws/team/{invitations-table.tsx,invite-flyout.tsx,use-invite.ts}` with tests
- Delete: `ws/team/members-manager.tsx`, `members-manager.test.tsx` (its invitation cases move to the new tests)
- Create: `e2e/mail/invite-flyout-journey.spec.ts`
- Modify: `ws/team/page.tsx`, `W/lib/commands/built-in.ts` (+ test; "Invite a teammate" → `teamHref(…, { invite: true })`), `W/messages/workspace/{en,de}.ts`, `packages/ui/README.md` ("Shown once", "A change of access asks"), `eslint.config.mjs` (no `team` file is left), `e2e/team-journey.spec.ts`, `e2e/support/team.ts` (`inviteMember` onto the flyout: `invitation-journey.spec.ts` and `emailed-invitation-journey.spec.ts` are not edited here), `e2e/shell-palette.spec.ts`, `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 8 (the action column), 16 (merged first: both edit `built-in.ts`, its test and `shell-palette.spec.ts`), 20 (the page, `rolesGrantableBy`, the role sentences); `listInvitations`, `createInvitation`, `revokeInvitation`, `HashRedirect`, `CodeBlock`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // use-invite.ts
  export function useInvite(workspaceId: string): { email: string; setEmail(v: string): void; role: WorkspaceRole; setRole(r: WorkspaceRole): void;
    dirty: boolean; pending: boolean; emailError: string | null; error: string | null;
    link: string | null;        // the invitation link when the answer carried one: held in this hook's state only, dropped by reset()
    copied: boolean; markCopied(): void; submit(): Promise<"sent" | "link" | null>; reset(): void };
  // role starts "viewer"; the link is never passed to a notice, the URL, a storage or a log
  ```
- Section "Invitations" (only with `members:add`): `DataTable` of open invitations: Email (primary, no link), Role, Invited by, Expires ("in 5 days", the date as tooltip), a neutral chip "Link, shown once" only for a manual one; the action column "Revoke" where `canManageMember(actor, invitation.role, "add")`. Empty: "No open invitations."; a workspace with one member shows an `EmptyState` there ("Invite the people who should see or build your dashboards.", "Invite member").
- Invite flyout (`?invite=1`, lifecycle from `form-flyout.tsx`; `HashRedirect` sends `#invite-email` here): title "Invite member", description the workspace; "Email" (`type="email"`, the focus), "Role" as the `CardOptionGroup` of `rolesGrantableBy`, Viewer chosen; footer Cancel, "Invite member". A role without `members:add` that opens `?invite=1` gets no flyout and a notice.
  - With mail: the flyout closes, notice "Invitation sent to {email}.", the row is in the table.
  - Without mail (`inviteUrl` in the answer): the done state: "Send this link to {email}. It is shown only once and works for 7 days." / "Schick diesen Link an {email}. Er wird nur einmal angezeigt und gilt 7 Tage.", the link in a `CodeBlock` with Copy, footer "Done". Closing before Copy was pressed asks "Close without copying the link?" / "It cannot be shown again. Revoke the invitation and invite again to get a new one." The done state is not URL state: a reload shows the list.
  - Errors: 409 `membership_exists` is the Email field's error ("{email} is already a member."); 502 `email_delivery_failed` the Banner ("The invitation was created, but the email could not be sent. Invite again to send a new link."); 403 the Banner.
- Revoke asks: "Revoke the invitation for {email}?" / "The link stops working at once." / "Revoke invitation" (destructive); then "Invitation revoked.", the row gone, the focus on the next row.

- [ ] **Step 1:** Failing unit tests. `use-invite.test.tsx`: `the link is in component state only: after submit it is in no URL, no notice, neither storage and no console call` (spies on `history`, `useNotify`, both storages, `console`; Review Focus 4); `reset drops it`; `409 is the email error, 502 and 403 the form error`; `a double submit sends one request`. `invite-flyout.test.tsx`: `only rolesGrantableBy's roles are offered and Viewer is chosen`; `the done state shows the link once with Copy and "Done"`; `closing before Copy asks; after Copy it closes without a question; either way the link is gone when the flyout opens again`. `invitations-table.test.tsx`: `Revoke is shown only where the actor may grant that role`; `the chip only for a manual invitation`.
- [ ] **Step 2:** Implement; delete `members-manager.tsx`; the README's two sharpened rules.
- [ ] **Step 3:** Journeys (en, de). `team-journey`: `Revoke asks; Cancel keeps the row`; `?invite=1 on reload opens the flyout; Back with a typed address asks`; `a viewer who opens ?invite=1 gets no flyout` (Review Focus 4); `team#invite-email lands on ?invite=1`. `invitation-journey` runs unedited through the rewritten `inviteMember` (the default stack has no mail); new in `team-journey`: `the link is shown once; a reload shows the row with "Link, shown once" and no link anywhere in the page`. `shell-palette`: `"Invite a teammate" opens the flyout`. `pnpm build && pnpm e2e:mail`: `emailed-invitation-journey` unedited and green; the new `invite-flyout-journey` (`test` from `e2e/mail/fixtures.ts`): `with mail the flyout closes with "Invitation sent to …", shows no link, and the row has no "Link, shown once" chip`.
- [ ] **Step 4:** States `invite-flyout` (`layer`; the Expires cells of the table behind it masked) and `invite-link-once` (Expires masked): the `admin` stack sends mail, so the state fulfils the one `POST …/invitations` with `page.route` and the contract's answer carrying `inviteUrl: "https://app.example.org/invite/…"` (a fixed made-up token; "Resolved while planning"). `pnpm visual:update admin -g invite`, `pnpm visual:update shell -g area-admin` (retaken again: the invitations table), `pnpm visual`. Commit, PR. Allowance: 20 baselines.

---

### Task 22: Projects: table, tiles, flyout, archive

**Files:**

- Create: `W/lib/projects.ts`, `projects.test.ts`; `ws/settings/projects/{projects-table.tsx,project-flyout.tsx,projects-query.ts,loading.tsx,error.tsx}` with tests
- Rewrite: `ws/settings/projects/page.tsx`; delete `project-list.tsx`, `project-list.test.tsx`, `ws/create-project-form.tsx`
- Modify: `apps/web/src/project-navigation.test.tsx`, `W/messages/settings/{en,de}.ts`, `W/app/globals.css` and `globals-css.test.ts` ("Projects (#640)" goes), `eslint.config.mjs`, `e2e/dev-mode/admin.dev.spec.ts` (CI `check` runs it, `pnpm web:dev-journeys`: its Projects steps go through "New project", the flyout's "Name" and "Create project", then the row; its LEGACY SELECTORS comment goes), `e2e/support/labels.ts` if a key `projectLabels` reads is renamed (else the keys stay), `e2e/projects-journey.spec.ts` (rewritten), `e2e/active-project-journey.spec.ts` (selectors), `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`projectsHref`), 2 (merged first: states behind a layer show the top bar with the logo), 8 (the action column), `useFlyoutParam`, `useFormFlyout`, `useProjectSwitch`, `listProjects`, `listDashboards`, `listConnections`, `createProject`, `renameProject`, `archiveProject`, `unarchiveProject`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/lib/projects.ts — pure
  export function projectName(value: string): { name: string } | { error: "empty" | "too-long" };   // today's rule, moved: trimmed, 1 to 100 characters
  export type ProjectContents = { dashboards: number; sources: number } | null;                    // null: a list could not be read
  export function projectContents(projectIds: readonly string[], dashboards: readonly { projectId: string | null }[] | null,
    connections: readonly { projectId: string | null }[] | null): Map<string, ProjectContents>;
  // ws/settings/projects/projects-query.ts
  export function parseProjectsQuery(query: Record<string, string | string[] | undefined>): { show: "active" | "archived"; project: string | null };
  ```
- Page: `PageHeader` "Projects", "3 active, 1 archived", primary "New project" (`projects:create`; `?project=new`); no "Back to settings". Tiles (`?show=`): Active (default), Archived (only while one exists). `DataTable`: Project (primary; the neutral chip "Shown now" on the member's active project; the row link opens the rename flyout with `projects:rename`, else plain), Contents ("4 dashboards, 2 sources"; "–" when a list could not be read, and nothing else fails), Created (relative, low priority). Row menu: "Rename", "Show only this project" (`useProjectSwitch`; not for an archived one), "Archive"; under the Archived tile the action column "Unarchive". Under the table today's hint as one quiet line. A viewer sees the table without menus. No project: `EmptyState` ("Projects group dashboards and sources, for a product or a client.", "New project").
- Flyout (`?project=new|<id>`): one field "Name"; footer Cancel, "Create project" or "Rename project" (disabled with "No changes to save." while unchanged).
- Archive asks (not destructive): "Archive {name}?" / "Its 4 dashboards and 2 sources leave the lists and pickers. Screens keep showing its dashboards. You can unarchive it at any time." / "Archive project". Before the implementation, read what `setProjectArchived` (`packages/database`) does to memberships' active project: `listMembershipsForUser` already answers `activeProjectId: null` while the stored project is archived, so the member is on "All projects" after the reload; if the page's own state would still show the project, switch first with `useProjectSwitch`, as the switcher does. Say in the PR which it was. Unarchive runs at once. Results are notices: "Created Mobile apps.", "Renamed to Mobile apps.", "Archived Mobile apps." with the action "Undo" (unarchive).

- [ ] **Step 1:** Failing unit tests. `projects.test.ts`: `projectName` for spaces, 100 and 101 characters, surrounding space; `projectContents` counts per project, ignores `projectId: null`, gives null for a project when either list is null. `projects-query.test.ts`: `{}`, `show=nope`, arrays. `projects-table.test.tsx`: `the Archived tile only with an archived project`; `"Shown now" on the active one`; `a viewer has no menu and a plain row`; `"–" when the dashboards could not be read`. `project-flyout.test.tsx`: `a name of spaces is the field's error`; `rename is disabled until the name differs`.
- [ ] **Step 2:** Implement. `pnpm web:dev-journeys` green. `projects-journey.spec.ts` rewritten (en, de): `create through the flyout; the notice names it; the row shows 0 dashboards, 0 sources`; `rename`; `Archive asks and names what it hides; Cancel keeps it; confirming moves it under Archived and "Undo" brings it back`; `archiving the project shown now leaves the member on All projects` (the switcher says so after the reload); `Unarchive runs at once`; `?project=<unknown> shows the list and a notice`; `Back with a typed name asks`; `a viewer sees no actions`. `active-project-journey` green.
- [ ] **Step 3:** State `projects` (the seed's two active and one archived, the Active tile; the Created cells masked). `pnpm build && pnpm visual:update admin -g projects`, `pnpm visual admin`. Commit, PR. Allowance: 10 baselines.

---

### Task 23: Settings: one form, read-only view, danger zone, anchors

**Files:**

- Move and rewrite: `ws/settings/page.tsx` → `ws/settings/(page)/page.tsx` (the URL is unchanged; the group keeps the page's boundaries off `settings/projects` and `settings/themes`); create `ws/settings/(page)/{settings-form.tsx,settings-view.tsx,delete-workspace-card.tsx,settings-draft.ts,loading.tsx,error.tsx}` with tests
- Delete: `ws/settings/{rename-workspace-form.tsx,time-zone-form.tsx,screen-language-form.tsx,display-currency-form.tsx,delete-workspace.tsx}`; `settings-i18n.test.tsx` is rewritten on roles and names (after Task 1's split it holds only this page's cases)
- Modify: `W/lib/api.ts` (one `updateWorkspace`; the four single-field functions go when nothing calls them), `W/messages/settings/{en,de}.ts` (keys `projectLabels` in `e2e/support/labels.ts` reads from `settings.workspaceSettings` stay, or `labels.ts` follows in this PR), `packages/ui/README.md` (the settings page pattern), `eslint.config.mjs`, `e2e/settings-journey.spec.ts`, `e2e/workspace-delete-journey.spec.ts` (rewritten), `e2e/visual/admin.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 1 (`settingsHref`, `teamHref`, `projectsHref`), 2 (merged first: `settings-delete-question` shows the top bar with the logo), 16 (`useNewWorkspaceFlyout`), `useLeaveGuard`, `useConfirmation` (`typeToConfirm`), `HashRedirect`, `HashFocus`, `Combobox`, `getWorkspace`, `getCurrencyConversion`, `deleteWorkspace`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // settings-draft.ts — pure
  export type SettingsDraft = { name: string; timeZone: string; screenLocale: Locale | null; displayCurrency: string | null };
  export function settingsDraft(workspace: Workspace): SettingsDraft;
  export function settingsPatch(stored: SettingsDraft, draft: SettingsDraft): Partial<SettingsDraft> | null;   // only what changed; null: nothing did
  export function settingsFieldOfError(code: string): keyof SettingsDraft | null;
  // currency_not_covered, currency_conversion_off → displayCurrency; an unknown zone → timeZone; a refused name → name; else null
  export function timeZoneOptions(stored: string, now: Date, locale: string): { value: string; label: string; description: string }[];
  // Intl.supportedValuesOf("timeZone"), each with its current offset ("UTC+1"); the stored zone is kept when the browser does not list it
  // W/lib/api.ts
  export function updateWorkspace(workspaceId: string, patch: Partial<SettingsDraft>): Promise<WorkspaceResponse>;   // one PATCH /v1/workspaces/:id
  ```
- Page: `PageHeader` "Settings", "{workspace}. Your role: Admin.", primary "Save changes" (`workspace:rename`; disabled with "No changes to save." while clean; the action's `onClick` lives in the client form, which renders the header). `Card` "General": "Name"; "Time zone" (`Combobox` with search; description "“Today” and daily numbers on dashboards follow this zone."); "Screens' language" (`Select`: "Automatic ({language})", then the languages; today's hint). `Card` "Currency": "Amounts in several currencies" (`Select`; today's hint with the link to the rates' source, a new tab, `rel="noreferrer"`); without rates one line and no control. `Card tone="danger"` "Delete workspace" (`workspace:delete`; `id="delete-workspace"`): one sentence, the button; the question: title "Delete {workspace}?", text "Its dashboards, sources and their data, screens, goals, themes and memberships are deleted. This cannot be undone.", the field "Type {workspace} to confirm", the button "Delete workspace"; the person's only workspace: the button disabled with "This is your only workspace. Create another one first." and the card offers "New workspace" (the shell's flyout); 409 `workspace_busy` and `workspace_last`: the card's error line and a notice; success is a full page load, as today.
- One Save: `updateWorkspace` with `settingsPatch`; a refused field is that field's error, the form stays dirty and nothing is saved; success: notice "Settings saved.", the shell's workspace name updated (`router.refresh()`). The form registers `useLeaveGuard(dirty, …, { history: true })`. Last save wins (#1207): no conflict check is built.
- Without `workspace:rename`: "General" and "Currency" as `KeyValueList`s and the line "Owners and admins change these settings." The three link cards go; `#projects` and `#members` are replaced after load by `projectsHref` and `teamHref` (`HashRedirect`); `#delete-workspace` scrolls to the danger card and focuses its heading (`HashFocus`).

- [ ] **Step 1:** Failing unit tests. `settings-draft.test.ts`: `nothing changed → null`; `two changed fields → exactly those two`; `a cleared currency → { displayCurrency: null }`; `settingsFieldOfError` for each code; `timeZoneOptions keeps a stored zone the browser does not list and gives each option its offset`. `settings-form.test.tsx`: `Save is disabled with its reason while clean`; `one request with only the changed fields` (name and zone changed: the mock is called once with those two keys); `a refused field shows its error, keeps the form dirty and the other typed values`; `the delete button is disabled with its reason for the only workspace`. `settings-view.test.tsx`: `a viewer sees the four values and the line, no input and no Save`.
- [ ] **Step 2:** Implement; boundaries inside `(page)/`.
- [ ] **Step 3:** Journeys (en, de; `hydrated` on the Name field). `settings-journey`: `two changed fields are saved by one PATCH` (count the requests) `and the shell shows the new name`; `a dirty form, then a menu link: the leave question; Stay keeps the input`; `Back from a dirty form asks`; `a viewer's read-only view`; `settings#projects lands on Projects, settings#members on Team, settings#delete-workspace focuses the danger card's heading`; `the time zone is found by typing "Berl"`. `workspace-delete-journey` rewritten: `the question's button stays disabled until the name is typed; a wrong name keeps it disabled; deleting loads / in full`; `the only workspace cannot be deleted and offers New workspace`. `shell-navigation shell-menus` green.
- [ ] **Step 4:** States `settings` (the owner's form) and `settings-delete-question` (`layer`: the modal, the name not typed). `pnpm build && pnpm visual:update admin -g settings`, `pnpm visual admin`. Commit, PR. Allowance: 20 baselines.

---

### Task 24: Cleanup and stage close-out

**Files:**

- Delete: `W/app/styles/auth.css` (no import is left: Tasks 15, 16 and 17 removed the last three)
- Modify: `W/app/globals.css`, `globals-css.test.ts`, `eslint.config.mjs`, `eslint.layering.test.ts` (the stylesheet list), `packages/ui/README.md`, `docs/milestones/18-web-ui-redesign.md`, `CLAUDE.md` (the `LEGACY_WEB` sentence and `app/styles/` if their examples changed), `docs/release.md` or the repository's branch protection notes (the prepared rule)

**Interfaces:**

- Consumes: every task.
- `globals.css`, by the spec's lists ("How the legacy CSS shrinks"):
  - Removed: `.container`, `.subtitle`, `.nav`, `.nav-brand`, `.nav-links`, `.brand-dot` (Task 10 may have taken these), `.section-label`, `.copy-link`, the workspace-creation `.checkbox`, `.deploy-notice`, `.projects-*` (Task 22), `.page-header`, `.page-meta`, `.role-badge`, `.inline`, and each shared bare class (`card`, `row`, `label`, `value`, `field`, `stack`, `actions`, `notice`, `error`, `muted`, `help`, `meta`, `dot`, `danger`, `primary`, `link-button`, `visually-hidden`) whose last reader was a stage 4 page.
  - Kept for stage 5: the Signal tokens, every shared bare class the Studio, the goal form, the expression builder, the format editor or the kiosk still names, the theme preview's section, everything under "Studio" and "Display modes", `.tile-grid` and `.tile-skeleton`.
- `LEGACY_WEB` after the stage holds stage 5's entries only: the Studio's page and the two boundary files beside it, the six data editor files, the goal form, the connector icon, the project select.

- [ ] **Step 1:** Extend `globals-css.test.ts`: move `role-badge`, `section-label` and `page-header` from its "kept" list to `removed`, add the rest of the "Removed" list above, and add a "kept" assertion for the Signal tokens' block and for one Studio class per section. A second test in the file: `LEGACY_WEB holds no entry marked stage 4` (reads `eslint.config.mjs`). Expected: FAIL on the first half.
- [ ] **Step 2:** Before deleting, prove each class has no reader: for each, `grep -rn "<class>" apps/web/src packages/ui/src` outside `globals.css`, as a `className` word and as a prefix of a template (`` `role-${…}` `` reads `.role-badge`'s family; a class built from a template counts as used). A class that still has a reader stays, is taken off the test's list and is named in the PR with its reader and stage. Delete the rules and `auth.css`; `pnpm build`; `pnpm e2e kiosk-tabs tv-mode live-screen-journey` and the Studio's journeys (`grep -l "studio" e2e/*.spec.ts`), both projects.
- [ ] **Step 3:** `LEGACY_WEB`: remove every stage 4 entry that is left; `pnpm lint` passes with no new disable comment. `grep -rn "test.fixme" e2e` prints nothing.
- [ ] **Step 4:** Full run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, `pnpm web:build-check`, `pnpm openapi:check`, `pnpm e2e` (both projects), `pnpm e2e:mail`, `pnpm visual` (both stacks, three engines). `git diff --stat <stage start>..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing. Count the stage's new baselines: `git diff --diff-filter=A --name-only <stage start>..HEAD -- e2e/visual/__screenshots__ | wc -l` is at most 340 (planned: 308). Note each engine's `admin` job time against the budget in `ci.yml`.
- [ ] **Step 5:** Walk the stage 4 spec section by section in Chromium: light and dark, English and German, at 320, 375, 768, 1,280 and 1,920 px, the keyboard once per page; the first run once on a phone; the walk once on the `mail` stack in both languages (the confirm step and the landing are otherwise seen in one); the entry forms once with a password manager's autofill and save in Chromium and Safari; the invite flyout and the entry forms on a real iPhone (#1273: the keyboard must not cover the primary button; the issue closes only with a device in hand); `global-error` once by hand. Each deviation becomes an issue in the milestone.
- [ ] **Step 6:** `packages/ui/README.md`, "Page patterns": the entry frame, the site frame, the settings page, "A change of access asks", "Shown once" (Tasks 3, 21 and 23 wrote theirs: check they hold what was built), the new components and props.
- [ ] **Step 7:** Milestone document: an "Issues, stage 4" table (one row per task); under "Contracts, schema and the merge to `main`" the truthful merge note: migrations `0113` (the budget's table; every existing account counts as confirmed) and `0114` (three nullable columns) run with the API's release; the contract's additions and their defaults (`emailConfirmation` "off", `emailConfirmed` true, `terms` null), the three new routes, the three closed library routes, the error `email_not_confirmed` on the two create routes; **stage 4 itself needs no deploy order** (a new web app on an old API shows no confirm step and no terms box; an old web app on the new API works, except that a new account's "Create workspace" is refused with the general error until the new web app is live), while "API first" stays for stage 3's migration `0112` and its API changes; the hosted service sets the two terms addresses only after the new web app is live, and checks its sending domain's records with a real sign-up before the gate is on (its private runbook, not this repository). A "Stage 4 close-out" section: the baseline count against the cap of 340, minutes per engine job with the `admin` suite, the spec walk, known gaps with their owning stage (the two stage 4 lines removed), and "Open for the owner": every item of the spec's "Decided in the owner's name" and every visible choice of the tasks' PR bodies.
- [ ] **Step 8:** Branch protection for `main` (for stage 5's merge): write the rule as the owner will confirm it in GitHub (required checks `check`, `docker`, `e2e`, `migrations`, `selfhost`, `visual`, `web-build-env`; pull requests only; no force push) into the milestone's close-out; apply nothing. Commit, PR. Allowance: 0 baselines.
